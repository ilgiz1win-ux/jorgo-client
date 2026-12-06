-- Партнерлор өз электровелосипедин ижарага берет (жарыя катары: кардар ээсине түз чалат / WhatsApp).
-- listings таблицасына kind ('sale' | 'rent') жана period ('day' | 'week' | 'month') кошулат.
-- Ижара жарыялары өзүнчө текшерилет: settings.listings.rentModeration (демейки: true — адегенде админ текшерет).
-- Бөлүмдү админ өчүрүп-күйгүзөт: settings.sections.partnerRent.
-- 037–038 иштетилгенден кийин иштетиңиз. Кайра иштетсе зыяны жок.

alter table public.listings add column if not exists kind text not null default 'sale';
alter table public.listings add column if not exists period text;
alter table public.listings drop constraint if exists listings_kind_check;
alter table public.listings add constraint listings_kind_check check (kind in ('sale', 'rent') and (period is null or period in ('day', 'week', 'month')) and (kind = 'sale' or period is not null));
create index if not exists listings_kind on public.listings (kind, status, created_at desc);

-- Жөндөөлөргө жаңы ачкычтар (бар болсо тийбейт)
update public.settings set value = value || jsonb_build_object('rentModeration', true) where key = 'listings' and not (value ? 'rentModeration');
update public.settings set value = value || jsonb_build_object('partnerRent', jsonb_build_object('enabled', true, 'note', '')) where key = 'sections' and not (value ? 'partnerRent');

-- Жарыя түрүнө жараша текшерүү күйүкпү
create or replace function public.listing_moderation(p_kind text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select (value->>(case when p_kind = 'rent' then 'rentModeration' else 'moderation' end))::boolean from public.settings where key = 'listings'), true);
$$;

-- Ээси өзгөрткөндө: түрүн өзгөртө албайт; текшерүү өз түрү боюнча
create or replace function public.listings_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  modr boolean := public.listing_moderation(old.kind);
begin
  new.updated_at := now();
  new.kind := old.kind;
  if public.is_admin() then
    new.user_id := old.user_id; new.fee := old.fee; new.created_at := old.created_at;
    return new;
  end if;
  new.user_id := old.user_id; new.fee := old.fee; new.created_at := old.created_at; new.note := old.note;
  if new.status is distinct from old.status then
    if not (new.status in ('sold', 'hidden') or (new.status = 'active' and old.status in ('sold', 'hidden'))) then
      new.status := old.status;
    end if;
  end if;
  if (new.title, new.price, new.description, new.photos, new.video, new.period) is distinct from (old.title, old.price, old.description, old.photos, old.video, old.period)
     and modr and old.status <> 'pending' then
    new.status := 'pending';
  end if;
  return new;
end $$;

-- Бөлүм өчүк болсо жаңы жарыя жок: сатуу → sections.sell, ижара → sections.partnerRent
create or replace function public.sell_section_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kind = 'rent' then
    if not public.section_enabled('partnerRent') then raise exception 'rent_partner_disabled'; end if;
  elsif not public.section_enabled('sell') then
    raise exception 'sell_disabled';
  end if;
  return new;
end $$;

-- Жарыя берүү: эми түрү жана мөөнөтү менен (эски 6 параметрлүү версия алынат)
drop function if exists public.create_listing(text, integer, text, text, text[], text);
create or replace function public.create_listing(p_title text, p_price integer, p_description text, p_phone text, p_photos text[], p_video text default null, p_kind text default 'sale', p_period text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  cfg jsonb := coalesce((select value from public.settings where key = 'listings'), '{}'::jsonb);
  fee integer := case when coalesce((cfg->>'free')::boolean, true) then 0 else greatest(0, coalesce((cfg->>'fee')::int, 0)) end;
  kind text := case when p_kind = 'rent' then 'rent' else 'sale' end;
  modr boolean := public.listing_moderation(case when p_kind = 'rent' then 'rent' else 'sale' end);
  uid uuid := auth.uid();
  new_id uuid;
  base text := 'https://fnrexohuaephebnxcgrs.supabase.co/storage/v1/object/public/listings/';
begin
  if uid is null then raise exception 'login_required'; end if;
  if public.is_blacklisted(p_phone) then raise exception 'blocked'; end if;
  if (select count(*) from public.listings where user_id = uid and status in ('pending', 'active')) >= 5 then raise exception 'too_many'; end if;
  if exists (select 1 from unnest(coalesce(p_photos, '{}')) u where u not like base || uid::text || '/%' and u not like 'data:%')
     or (p_video is not null and p_video not like base || uid::text || '/%' and p_video not like 'data:%') then
    raise exception 'bad_media';
  end if;
  if fee > 0 and public.wallet_balance_of(uid) < fee then raise exception 'low_balance'; end if;
  insert into public.listings (user_id, title, price, description, phone, photos, video, status, fee, kind, period)
  values (uid, trim(p_title), p_price, trim(coalesce(p_description, '')), trim(p_phone), p_photos, nullif(p_video, ''),
    case when modr then 'pending' else 'active' end, fee, kind, case when kind = 'rent' then coalesce(p_period, 'day') end)
  returning id into new_id;
  if fee > 0 then
    insert into public.wallet_tx (user_id, amount, kind, note) values (uid, -fee, 'listing', 'Жарыя: ' || left(trim(p_title), 60));
  end if;
  perform public.notify_admins(
    case when kind = 'rent' then (case when modr then 'Партнер ижарага берет — текшерүүгө' else 'Партнердун ижара жарыясы чыкты' end)
         else (case when modr then 'Жаңы жарыя текшерүүгө' else 'Жаңы жарыя чыкты' end) end,
    left(trim(p_title), 80) || ' · ' || p_price || ' сом', '/admin/listings');
  return new_id;
end $$;
revoke all on function public.create_listing(text, integer, text, text, text[], text, text, text) from public, anon;
grant execute on function public.create_listing(text, integer, text, text, text[], text, text, text) to authenticated;
