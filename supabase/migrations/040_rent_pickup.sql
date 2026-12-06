-- Партнердун велосипедин ижарага алуу: брондоо + алып кетүүчү жер (дарек / карта).
-- Кардар «Ижарага алам» басат → ээсине билдирме кетет → кардарга дарек жана 2GIS / Google Maps шилтемеси ачылат.
-- Дарек брондогон кардарга гана көрүнөт (ээсинин жайгашкан жери баарына ачык эмес).
-- Ээси дарек кошо элек болсо — билдирмеде суралат; ээси даректи кошкондо кардарга билдирме барат.
-- Кардар Jorgo'нун ижарасындагыдай катталган болушу керек: аты-жөнү, телефон, селфи, паспорттун сүрөтү жана номери, 2 тууганы.
-- Партнер кардардын атын жана телефонун гана көрөт; паспорт, селфи, туугандары — админде гана (profiles: өзү + админ).
-- Кардар баш тартса / брондоо жокко чыгарылса — партнерге аты гана калат (телефону өчүрүлөт).
-- Кардар барып велосипедди көрүп, жакпаса баш тарта алат (акы алынбайт). Ээси «Берилди» десе жарыя «Ижарада» болот.
-- 039 иштетилгенден кийин иштетиңиз. Кайра иштетсе зыяны жок.

-- 1) Алып кетүүчү жер (жарыяга бирден)
create table if not exists public.listing_places (
  listing_id uuid primary key references public.listings (id) on delete cascade,
  address    text not null default '' check (char_length(address) <= 200),
  lat        double precision check (lat between -90 and 90),
  lng        double precision check (lng between -180 and 180),
  updated_at timestamptz not null default now()
);

-- 2) Брондоолор
create table if not exists public.listing_bookings (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  listing_id     uuid not null references public.listings (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  owner_id       uuid not null references auth.users (id) on delete cascade,
  customer_name  text not null default '',
  customer_phone text not null default '',
  status         text not null default 'requested' check (status in ('requested', 'taken', 'refused', 'cancelled')),
  note           text not null default '' check (char_length(note) <= 300)
);
create index if not exists listing_bookings_listing on public.listing_bookings (listing_id, created_at desc);
create index if not exists listing_bookings_user on public.listing_bookings (user_id, created_at desc);

alter table public.listing_places enable row level security;
alter table public.listing_bookings enable row level security;

-- Даректи: ээси, админ жана ушул жарыяны брондогон (ачык брондоосу бар) кардар окуйт
drop policy if exists "places read" on public.listing_places;
drop policy if exists "places owner write" on public.listing_places;
create policy "places read" on public.listing_places for select to authenticated using (
  public.is_admin()
  or exists (select 1 from public.listings l where l.id = listing_id and l.user_id = auth.uid())
  or exists (select 1 from public.listing_bookings b where b.listing_id = listing_places.listing_id and b.user_id = auth.uid() and b.status in ('requested', 'taken'))
);
create policy "places owner write" on public.listing_places for all to authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id and l.user_id = auth.uid()))
  with check (exists (select 1 from public.listings l where l.id = listing_id and l.user_id = auth.uid() and l.kind = 'rent'));

-- Брондоону: кардар өзү, жарыянын ээси, админ окуйт. Жазуу — функциялар аркылуу гана.
drop policy if exists "bookings read" on public.listing_bookings;
create policy "bookings read" on public.listing_bookings for select to authenticated
  using (user_id = auth.uid() or owner_id = auth.uid() or public.is_admin());

-- 3) Брондоо
create or replace function public.book_listing(p_listing uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  l public.listings;
  p public.profiles;
  b_id uuid;
  has_place boolean;
begin
  if uid is null then raise exception 'login_required'; end if;
  select * into l from public.listings where id = p_listing;
  if l.id is null or l.kind <> 'rent' then raise exception 'not_found'; end if;
  if l.user_id = uid then raise exception 'own_listing'; end if;
  if not public.section_enabled('partnerRent') then raise exception 'rent_partner_disabled'; end if;
  -- Ачык брондоо бар болсо — ошону кайтарабыз
  select id into b_id from public.listing_bookings where listing_id = p_listing and user_id = uid and status in ('requested', 'taken') limit 1;
  if b_id is not null then return b_id; end if;
  if l.status <> 'active' then raise exception 'not_available'; end if;
  select * into p from public.profiles where id = uid;
  if coalesce(p.phone, '') <> '' and public.is_blacklisted(p.phone) then raise exception 'blocked'; end if;
  -- Jorgo'нун ижарасындагыдай документтер толук болушу керек
  if p.id is null or char_length(trim(p.full_name)) < 2 or length(regexp_replace(p.phone, '\D', '', 'g')) < 9
     or p.selfie_path is null or p.passport_path is null or char_length(trim(p.passport_no)) < 5
     or (select count(*) from jsonb_array_elements(coalesce(p.relatives, '[]'::jsonb)) r
         where char_length(trim(coalesce(r->>'name', ''))) > 1 and length(regexp_replace(coalesce(r->>'phone', ''), '\D', '', 'g')) >= 9) < 2 then
    raise exception 'docs_required';
  end if;
  if (select count(*) from public.listing_bookings where user_id = uid and status = 'requested') >= 3 then raise exception 'too_many'; end if;
  insert into public.listing_bookings (listing_id, user_id, owner_id, customer_name, customer_phone)
  values (p_listing, uid, l.user_id, coalesce(p.full_name, ''), coalesce(p.phone, ''))
  returning id into b_id;
  has_place := exists (select 1 from public.listing_places where listing_id = p_listing and (address <> '' or lat is not null));
  perform public.notify_user(l.user_id, 'Велосипедиңизди ижарага алгысы келет 🔑',
    left(l.title, 60) || ' · ' || coalesce(nullif(p.full_name, ''), 'Кардар') || case when coalesce(p.phone, '') <> '' then ' · ' || p.phone else '' end
    || case when has_place then '' else '. Даректи же жайгашкан жерди кошуңуз — кардар күтүп жатат.' end,
    'info');
  return b_id;
end $$;
revoke all on function public.book_listing(uuid) from public, anon;
grant execute on function public.book_listing(uuid) to authenticated;

-- 4) Абалын өзгөртүү
--   кардар: requested → refused (көрүп жакпай калды / баш тартты)
--   ээси:   requested → taken (велосипед берилди, жарыя «Ижарада» болот) же cancelled
create or replace function public.set_booking_status(p_booking uuid, p_status text, p_note text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  b public.listing_bookings;
  t text;
begin
  select * into b from public.listing_bookings where id = p_booking;
  if b.id is null then raise exception 'not_found'; end if;
  if b.status <> 'requested' then raise exception 'bad_status'; end if;
  select title into t from public.listings where id = b.listing_id;
  if uid = b.user_id and p_status = 'refused' then
    update public.listing_bookings set status = 'refused', customer_phone = '', note = left(coalesce(p_note, ''), 300), updated_at = now() where id = b.id;
    perform public.notify_user(b.owner_id, 'Кардар ижарадан баш тартты',
      left(coalesce(t, ''), 60) || case when coalesce(p_note, '') <> '' then ' · ' || left(p_note, 120) else '' end, 'info');
  elsif (uid = b.owner_id or public.is_admin()) and p_status in ('taken', 'cancelled') then
    update public.listing_bookings set status = p_status, customer_phone = case when p_status = 'cancelled' then '' else customer_phone end, note = left(coalesce(p_note, ''), 300), updated_at = now() where id = b.id;
    if p_status = 'taken' then
      update public.listings set status = 'sold' where id = b.listing_id and status = 'active';
      -- Башка күтүп турган кардарларга: велосипед берилип кетти
      perform public.notify_user(x.user_id, 'Велосипед башка кардарга берилди', left(coalesce(t, ''), 80), 'info')
        from public.listing_bookings x where x.listing_id = b.listing_id and x.status = 'requested' and x.id <> b.id;
      update public.listing_bookings set status = 'cancelled', customer_phone = '', updated_at = now() where listing_id = b.listing_id and status = 'requested' and id <> b.id;
    else
      perform public.notify_user(b.user_id, 'Ижара брондоосу жокко чыгарылды',
        left(coalesce(t, ''), 60) || case when coalesce(p_note, '') <> '' then ' · ' || left(p_note, 120) else '' end, 'info');
    end if;
  else
    raise exception 'forbidden';
  end if;
end $$;
revoke all on function public.set_booking_status(uuid, text, text) from public, anon;
grant execute on function public.set_booking_status(uuid, text, text) to authenticated;

-- 5) Ээси даректи кошкондо / өзгөрткөндө — күтүп турган кардарларга билдирме
create or replace function public.listing_places_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' or (new.address, new.lat, new.lng) is distinct from (old.address, old.lat, old.lng) then
    perform public.notify_user(b.user_id, 'Велосипедди алып кетүүчү дарек келди 📍',
      left(coalesce(l.title, ''), 60) || case when new.address <> '' then ' · ' || left(new.address, 100) else '' end, 'info')
    from public.listing_bookings b join public.listings l on l.id = b.listing_id
    where b.listing_id = new.listing_id and b.status = 'requested';
  end if;
  return new;
end $$;
drop trigger if exists listing_places_notify on public.listing_places;
create trigger listing_places_notify before insert or update on public.listing_places
  for each row execute function public.listing_places_notify();

-- 6) GPS трекер: ижарага берүүчү велосипедине GPS трекер орнотуп, анын номерин (SIM номери же IMEI) милдеттүү түрдө жазат.
--    Номерсиз ижара жарыясы кабыл алынбайт. Номер ээсине жана админге гана көрүнөт.
--    Туура эмес / ойдон чыгарылган номер үчүн Jorgo (админ) жоопкерчилик албайт — ээси муну ырастайт (gps_ack).
create table if not exists public.listing_gps (
  listing_id uuid primary key references public.listings (id) on delete cascade,
  gps_number text not null check (char_length(gps_number) between 5 and 40),
  gps_ack    boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.listing_gps enable row level security;
drop policy if exists "gps read" on public.listing_gps;
create policy "gps read" on public.listing_gps for select to authenticated using (
  public.is_admin() or exists (select 1 from public.listings l where l.id = listing_id and l.user_id = auth.uid())
);

drop function if exists public.create_listing(text, integer, text, text, text[], text, text, text);
create or replace function public.create_listing(p_title text, p_price integer, p_description text, p_phone text, p_photos text[], p_video text default null, p_kind text default 'sale', p_period text default null, p_gps text default null)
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
  insert into public.listings (user_id, title, price, description, phone, photos, video, status, fee, kind, period)
  values (uid, trim(p_title), p_price, trim(coalesce(p_description, '')), trim(p_phone), p_photos, nullif(p_video, ''),
    case when modr then 'pending' else 'active' end, fee, kind, case when kind = 'rent' then coalesce(p_period, 'day') end)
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
    left(trim(p_title), 80) || ' · ' || p_price || ' сом' || case when kind = 'rent' then ' · GPS ' || gps else '' end, '/admin/listings');
  return new_id;
end $$;
revoke all on function public.create_listing(text, integer, text, text, text[], text, text, text, text) from public, anon;
grant execute on function public.create_listing(text, integer, text, text, text[], text, text, text, text) to authenticated;
