-- Кардарлар өз электровелосипедин сатуу үчүн жарыя берет (сүрөт + видео).
-- Жөндөөлөр settings таблицасында, key = 'listings': {"free": true, "fee": 200, "moderation": true}
--   free = true  → жарыя акысыз; false → fee сом кардардын балансынан алынат (wallet_tx, kind = 'listing').
--   moderation = true → жарыя адегенде админ текшерет (pending), анан чыгат.
-- 021–036 иштетилгенден кийин иштетиңиз. Кайра иштетсе зыяны жок.

insert into public.settings (key, value)
values ('listings', jsonb_build_object('free', true, 'fee', 200, 'moderation', true))
on conflict (key) do nothing;

-- Баланс тарыхында жарыя акысы
alter table public.wallet_tx drop constraint if exists wallet_tx_kind_check;
alter table public.wallet_tx add constraint wallet_tx_kind_check check (kind in ('topup', 'outcall', 'refund', 'adjust', 'rent', 'damage', 'listing'));

create table if not exists public.listings (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 3 and 80),
  price       integer not null check (price between 0 and 10000000),
  description text not null default '' check (char_length(description) <= 1500),
  phone       text not null check (char_length(phone) between 9 and 20),
  photos      text[] not null default '{}' check (cardinality(photos) between 1 and 8),
  video       text,
  status      text not null default 'pending' check (status in ('pending', 'active', 'sold', 'hidden', 'rejected')),
  fee         integer not null default 0,
  note        text not null default '',              -- админдин түшүндүрмөсү (мисалы, эмне үчүн четке кагылды)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists listings_status on public.listings (status, created_at desc);
create index if not exists listings_user on public.listings (user_id);
alter table public.listings enable row level security;

drop policy if exists "listings read" on public.listings;
drop policy if exists "listings owner update" on public.listings;
drop policy if exists "listings owner delete" on public.listings;
drop policy if exists "listings admin" on public.listings;
-- Баары чыккан жарыяларды көрөт; ээси — өзүнүкүн; админ — баарын
create policy "listings read" on public.listings for select using (status in ('active', 'sold') or user_id = auth.uid() or public.is_admin());
create policy "listings owner update" on public.listings for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "listings owner delete" on public.listings for delete to authenticated using (user_id = auth.uid());
create policy "listings admin" on public.listings for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- Жаңы жарыя create_listing аркылуу гана (акы жана текшерүү ошол жерде)
revoke insert on public.listings from anon, authenticated;

-- Ээси өзгөртсө: акы, ээси, түзүлгөн убакыт өзгөрбөйт; абалын «сатылды» же «жашыруун» гана кыла алат;
-- текшерүү күйүк болсо, мазмунун өзгөрткөндө кайра текшерүүгө кетет.
create or replace function public.listings_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  modr boolean := coalesce((select (value->>'moderation')::boolean from public.settings where key = 'listings'), true);
begin
  new.updated_at := now();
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
  if (new.title, new.price, new.description, new.photos, new.video) is distinct from (old.title, old.price, old.description, old.photos, old.video)
     and modr and old.status <> 'pending' then
    new.status := 'pending';
  end if;
  return new;
end $$;
drop trigger if exists listings_guard on public.listings;
create trigger listings_guard before update on public.listings for each row execute function public.listings_guard();

-- Жарыя берүү
create or replace function public.create_listing(p_title text, p_price integer, p_description text, p_phone text, p_photos text[], p_video text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  cfg jsonb := coalesce((select value from public.settings where key = 'listings'), '{}'::jsonb);
  is_free boolean := coalesce((cfg->>'free')::boolean, true);
  fee integer := case when coalesce((cfg->>'free')::boolean, true) then 0 else greatest(0, coalesce((cfg->>'fee')::int, 0)) end;
  modr boolean := coalesce((cfg->>'moderation')::boolean, true);
  uid uuid := auth.uid();
  new_id uuid;
  base text := 'https://fnrexohuaephebnxcgrs.supabase.co/storage/v1/object/public/listings/';
begin
  if uid is null then raise exception 'login_required'; end if;
  if public.is_blacklisted(p_phone) then raise exception 'blocked'; end if;
  if (select count(*) from public.listings where user_id = uid and status in ('pending', 'active')) >= 5 then raise exception 'too_many'; end if;
  -- Файлдар ушул кардардын папкасынан гана
  if exists (select 1 from unnest(coalesce(p_photos, '{}')) u where u not like base || uid::text || '/%' and u not like 'data:%')
     or (p_video is not null and p_video not like base || uid::text || '/%' and p_video not like 'data:%') then
    raise exception 'bad_media';
  end if;
  if fee > 0 and public.wallet_balance_of(uid) < fee then raise exception 'low_balance'; end if;
  insert into public.listings (user_id, title, price, description, phone, photos, video, status, fee)
  values (uid, trim(p_title), p_price, trim(coalesce(p_description, '')), trim(p_phone), p_photos, nullif(p_video, ''), case when modr then 'pending' else 'active' end, fee)
  returning id into new_id;
  if fee > 0 then
    insert into public.wallet_tx (user_id, amount, kind, note) values (uid, -fee, 'listing', 'Жарыя: ' || left(trim(p_title), 60));
  end if;
  perform public.notify_admins(case when modr then 'Жаңы жарыя текшерүүгө' else 'Жаңы жарыя чыкты' end,
    left(trim(p_title), 80) || ' · ' || p_price || ' сом', '/admin/listings');
  return new_id;
end $$;
revoke all on function public.create_listing(text, integer, text, text, text[], text) from public, anon;
grant execute on function public.create_listing(text, integer, text, text, text[], text) to authenticated;

-- Админ чечим кабыл алганда — ээсине билдирме; четке кагылса, алынган акы кайтарылат
create or replace function public.listings_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status and public.is_admin() then
    if new.status = 'active' and old.status = 'pending' then
      perform public.notify_user(new.user_id, 'Жарыяңыз чыкты ✅', new.title, 'info');
    elsif new.status = 'rejected' then
      perform public.notify_user(new.user_id, 'Жарыя кабыл алынган жок', new.title || case when new.note <> '' then ' · ' || new.note else '' end, 'info');
      if new.fee > 0 and not exists (select 1 from public.wallet_tx where kind = 'refund' and note = 'Жарыя кайтарылды: ' || new.id::text) then
        insert into public.wallet_tx (user_id, amount, kind, note) values (new.user_id, new.fee, 'refund', 'Жарыя кайтарылды: ' || new.id::text);
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists listings_notify on public.listings;
create trigger listings_notify after update on public.listings for each row execute function public.listings_notify();

-- Сүрөт жана видео: баары көрөт; кирген кардар өз папкасына гана жүктөйт (сүрөт ≤ 50 МБ, видео ≤ 50 МБ)
insert into storage.buckets (id, name, public) values ('listings', 'listings', true) on conflict (id) do update set public = true;
drop policy if exists "listing media read" on storage.objects;
drop policy if exists "listing media upload" on storage.objects;
drop policy if exists "listing media delete" on storage.objects;
create policy "listing media read" on storage.objects for select using (bucket_id = 'listings');
create policy "listing media upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'listings' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "listing media delete" on storage.objects for delete to authenticated
  using (bucket_id = 'listings' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
do $$
begin
  update storage.buckets set file_size_limit = 52428800,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp']
  where id = 'listings';
exception when others then null;
end $$;
