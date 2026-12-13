-- 043: Жарыянын шаары — велосипед кайсы шаарда сатылат / ижарага берилет.
-- Сатып алуучу шаар боюнча тандай алат. Эски жарыялар — Бишкек.
-- create_listing'ке p_city кошулат (default бар — эски колдонмо версиялары да иштей берет).

alter table public.listings add column if not exists city text not null default 'Бишкек';
do $$ begin
  alter table public.listings add constraint listings_city_check check (char_length(trim(city)) between 2 and 40);
exception when duplicate_object then null; end $$;
create index if not exists listings_city on public.listings (kind, city, created_at desc);

drop function if exists public.create_listing(text, integer, text, text, text[], text, text, text, text);
create or replace function public.create_listing(p_title text, p_price integer, p_description text, p_phone text, p_photos text[], p_video text default null, p_kind text default 'sale', p_period text default null, p_gps text default null, p_city text default null)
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
  gps text := left(trim(coalesce(p_gps, '')), 40);
  v_city text := coalesce(nullif(left(trim(coalesce(p_city, '')), 40), ''), 'Бишкек');
  base text := 'https://fnrexohuaephebnxcgrs.supabase.co/storage/v1/object/public/listings/';
begin
  if uid is null then raise exception 'login_required'; end if;
  if kind = 'rent' and length(regexp_replace(gps, '\D', '', 'g')) < 5 then raise exception 'gps_required'; end if;
  if public.is_blacklisted(p_phone) then raise exception 'blocked'; end if;
  if (select count(*) from public.listings where user_id = uid and status in ('pending', 'active')) >= 5 then raise exception 'too_many'; end if;
  if exists (select 1 from unnest(coalesce(p_photos, '{}')) u where u not like base || uid::text || '/%' and u not like 'data:%')
     or (p_video is not null and p_video not like base || uid::text || '/%' and p_video not like 'data:%') then
    raise exception 'bad_media';
  end if;
  if fee > 0 and public.wallet_balance_of(uid) < fee then raise exception 'low_balance'; end if;
  insert into public.listings (user_id, title, price, description, phone, photos, video, status, fee, kind, period, city)
  values (uid, trim(p_title), p_price, trim(coalesce(p_description, '')), trim(p_phone), p_photos, nullif(p_video, ''),
    case when modr then 'pending' else 'active' end, fee, kind, case when kind = 'rent' then coalesce(p_period, 'day') end, v_city)
  returning id into new_id;
  if kind = 'rent' then
    insert into public.listing_gps (listing_id, gps_number) values (new_id, gps);
  end if;
  if fee > 0 then
    insert into public.wallet_tx (user_id, amount, kind, note) values (uid, -fee, 'listing', 'Жарыя: ' || left(trim(p_title), 60));
  end if;
  perform public.notify_admins(
    case when kind = 'rent' then (case when modr then 'Партнер ижарага берет — текшерүүгө' else 'Партнердун ижара жарыясы чыкты' end)
         else (case when modr then 'Жаңы жарыя текшерүүгө' else 'Жаңы жарыя чыкты' end) end,
    left(trim(p_title), 80) || ' · ' || p_price || ' сом · ' || v_city || case when kind = 'rent' then ' · GPS ' || gps else '' end, '/admin/listings');
  return new_id;
end $$;
revoke all on function public.create_listing(text, integer, text, text, text[], text, text, text, text, text) from public, anon;
grant execute on function public.create_listing(text, integer, text, text, text[], text, text, text, text, text) to authenticated;
