-- Админдердин ролдору: ижара панели менен дүкөн панели өзүнчө. Ижарага каттоону админ жасайт (кардардан Gmail гана).
--   all  — башкы админ: экөөнү тең көрөт, админдерди башкарат (мурунку админдердин баары ушул)
--   rent — ижара админи: ижара панели гана, ижарага тиешелүү билдирмелер гана
--   shop — дүкөн админи: дүкөн панели гана (заказ, оңдоо, мастер ж.б.), дүкөнгө тиешелүү билдирмелер гана
--   branch — точканын телефону: QR сканер жана ижара велосипеддерин ремонттоо гана (өз точкасы)
-- Supabase → SQL Editor → ушул файлды толук коюп, Run басыңыз. Кайра иштетсе зыяны жок.

alter table public.admins add column if not exists role text not null default 'all';
alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins add constraint admins_role_check check (role in ('all', 'rent', 'shop', 'branch'));
alter table public.admins add column if not exists branch text not null default '';

-- Кирген админдин ролу (админ эмес болсо — null)
create or replace function public.my_admin_role()
returns text
language sql
stable
security definer
set search_path = public
as $$ select role from public.admins where user_id = auth.uid(); $$;
revoke all on function public.my_admin_role() from public;
grant execute on function public.my_admin_role() to authenticated;

create or replace function public.is_main_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select exists (select 1 from public.admins where user_id = auth.uid() and role = 'all'); $$;
revoke all on function public.is_main_admin() from public;
grant execute on function public.is_main_admin() to authenticated;

-- Билдирме ижарагабы, дүкөнгөбү же экөөнөбү (баланс толуктоо, чат — экөөнө тең)
create or replace function public.admin_scope_of(p_title text, p_link text)
returns text
language sql
immutable
as $$
  select case
    when coalesce(p_link, '') like '/admin/wallets%' or coalesce(p_link, '') like '/admin/chat%' then 'both'
    when coalesce(p_link, '') like '/admin/rent%' or coalesce(p_link, '') like '/admin/partner%'
      or coalesce(p_title, '') ilike '%ижара%' or coalesce(p_title, '') ilike 'партнер%' then 'rent'
    else 'shop' end;
$$;

-- Билдирме: башкы админдерге бардыгы, ижара/дүкөн админдерине өз бөлүмүнүкү гана
create or replace function public.notify_admins(p_title text, p_body text, p_link text default null, p_dedupe text default null)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.notifications (user_id, title, body, kind, link, dedupe)
  select a.user_id, left(p_title, 120), left(coalesce(p_body, ''), 500), 'admin', p_link, p_dedupe from public.admins a
  where a.role = 'all' or (a.role <> 'branch' and public.admin_scope_of(p_title, p_link) in ('both', a.role))
  on conflict do nothing;
$$;
revoke all on function public.notify_admins(text, text, text, text) from public, anon, authenticated;

-- Админдер тизмеси ролу менен
drop function if exists public.admin_list();
create or replace function public.admin_list()
returns table (user_id uuid, login text, created_at timestamptz, role text, branch text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return query
    select a.user_id, coalesce(u.email, '')::text, a.created_at, a.role, a.branch
    from public.admins a join auth.users u on u.id = a.user_id
    order by a.created_at;
end $$;
revoke all on function public.admin_list() from public, anon;
grant execute on function public.admin_list() to authenticated;

-- Админ кошуу ролу менен (башкы админ гана). Точка болсо — кайсы точка экени да.
create or replace function public.admin_add(p_login text, p_role text, p_branch text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  digits text := regexp_replace(coalesce(p_login, ''), '\D', '', 'g');
  uid uuid;
begin
  if not public.is_main_admin() then raise exception 'main admin only'; end if;
  if p_role not in ('all', 'rent', 'shop', 'branch') then raise exception 'bad role'; end if;
  if p_role = 'branch' and coalesce(trim(p_branch), '') = '' then raise exception 'branch required'; end if;
  if position('@' in p_login) > 0 then
    select id into uid from auth.users where lower(email) = lower(trim(p_login));
  else
    if left(digits, 1) = '0' then digits := substr(digits, 2); end if;
    if length(digits) = 9 then digits := '996' || digits; end if;
    select id into uid from auth.users where email = digits || '@phone.jorgo.app';
  end if;
  if uid is null then return false; end if;
  insert into public.admins (user_id, role, branch) values (uid, p_role, case when p_role = 'branch' then left(trim(p_branch), 80) else '' end)
  on conflict (user_id) do update set role = excluded.role, branch = excluded.branch;
  return true;
end $$;
revoke all on function public.admin_add(text, text, text) from public, anon;
grant execute on function public.admin_add(text, text, text) to authenticated;

create or replace function public.admin_add(p_login text, p_role text)
returns boolean
language sql
security definer
set search_path = public
as $$ select public.admin_add(p_login, p_role, ''); $$;
revoke all on function public.admin_add(text, text) from public, anon;
grant execute on function public.admin_add(text, text) to authenticated;

-- Кирген админдин точкасы (точка ролу болсо)
create or replace function public.my_admin_branch()
returns text
language sql
stable
security definer
set search_path = public
as $$ select branch from public.admins where user_id = auth.uid(); $$;
revoke all on function public.my_admin_branch() from public;
grant execute on function public.my_admin_branch() to authenticated;

-- Эски бир аргументтүү версия (эски колдонмолор үчүн) — толук админ кошот, башкы админ гана
create or replace function public.admin_add(p_login text)
returns boolean
language sql
security definer
set search_path = public
as $$ select public.admin_add(p_login, 'all'); $$;
revoke all on function public.admin_add(text) from public, anon;
grant execute on function public.admin_add(text) to authenticated;

drop function if exists public.admin_set_role(uuid, text);
create or replace function public.admin_set_role(p_user uuid, p_role text, p_branch text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_main_admin() then raise exception 'main admin only'; end if;
  if p_role not in ('all', 'rent', 'shop', 'branch') then raise exception 'bad role'; end if;
  if p_role = 'branch' and coalesce(trim(p_branch), '') = '' then raise exception 'branch required'; end if;
  if p_user = auth.uid() and p_role <> 'all' then raise exception 'cannot demote yourself'; end if;
  update public.admins set role = p_role, branch = case when p_role = 'branch' then left(trim(p_branch), 80) else '' end where user_id = p_user;
end $$;
revoke all on function public.admin_set_role(uuid, text, text) from public, anon;
grant execute on function public.admin_set_role(uuid, text, text) to authenticated;

create or replace function public.admin_remove(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_main_admin() then raise exception 'main admin only'; end if;
  if p_user = auth.uid() then raise exception 'cannot remove yourself'; end if;
  if (select count(*) from public.admins where role = 'all' and user_id <> p_user) < 1 then raise exception 'last admin'; end if;
  delete from public.admins where user_id = p_user;
end $$;
revoke all on function public.admin_remove(uuid) from public, anon;
grant execute on function public.admin_remove(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Ижарага каттоо админ панелде: кардар Gmail'ин айтат, админ паспорт, селфи, туугандарды каттайт.
-- Ижара админи же башкы админ гана.
create or replace function public.is_rent_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select exists (select 1 from public.admins where user_id = auth.uid() and role in ('all', 'rent')); $$;
revoke all on function public.is_rent_admin() from public;
grant execute on function public.is_rent_admin() to authenticated;

-- Админ кардардын документтерин жүктөй алат (documents/<кардардын id>/...)
drop policy if exists "documents admin upload" on storage.objects;
drop policy if exists "documents admin change" on storage.objects;
drop policy if exists "documents admin delete" on storage.objects;
create policy "documents admin upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.is_rent_admin());
create policy "documents admin change" on storage.objects for update to authenticated
  using (bucket_id = 'documents' and public.is_rent_admin());
create policy "documents admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.is_rent_admin());

-- Gmail боюнча кардарды табуу: аккаунту барбы, мурун катталганбы
create or replace function public.admin_rent_lookup(p_email text)
returns table (user_id uuid, email text, has_profile boolean, profile jsonb)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_rent_admin() then raise exception 'rent admin only'; end if;
  return query
    select u.id, u.email::text, p.id is not null, case when p.id is null then null else to_jsonb(p) end
    from auth.users u left join public.profiles p on p.id = u.id
    where lower(u.email) = lower(trim(p_email))
    limit 1;
end $$;
revoke all on function public.admin_rent_lookup(text) from public, anon;
grant execute on function public.admin_rent_lookup(text) to authenticated;

-- Каттоону сактоо: профилди толтурат же жаңылайт, «текшерилди» деп белгилейт, кардарга билдирме
create or replace function public.admin_rent_register(p_user uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  existed boolean;
begin
  if not public.is_rent_admin() then raise exception 'rent admin only'; end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'no_user'; end if;
  select exists (select 1 from public.profiles where id = p_user and verified) into existed;
  insert into public.profiles (id, full_name, phone, birth_date, address, passport_no, passport_issued_by, phone2,
                               selfie_path, passport_path, license_path, relatives, verified)
  values (p_user,
    left(trim(coalesce(p->>'full_name', '')), 80), left(trim(coalesce(p->>'phone', '')), 30), left(trim(coalesce(p->>'birth_date', '')), 20),
    left(trim(coalesce(p->>'address', '')), 200), left(upper(trim(coalesce(p->>'passport_no', ''))), 30),
    left(trim(coalesce(p->>'passport_issued_by', '')), 80), left(trim(coalesce(p->>'phone2', '')), 30),
    nullif(p->>'selfie_path', ''), nullif(p->>'passport_path', ''), nullif(p->>'license_path', ''),
    coalesce(p->'relatives', '[]'::jsonb), true)
  on conflict (id) do update set
    full_name = excluded.full_name, phone = excluded.phone, birth_date = excluded.birth_date, address = excluded.address,
    passport_no = excluded.passport_no, passport_issued_by = excluded.passport_issued_by, phone2 = excluded.phone2,
    selfie_path = coalesce(excluded.selfie_path, public.profiles.selfie_path),
    passport_path = coalesce(excluded.passport_path, public.profiles.passport_path),
    license_path = coalesce(excluded.license_path, public.profiles.license_path),
    relatives = excluded.relatives, verified = true;
  if not existed then
    perform public.notify_user(p_user, 'Ижарага катталдыңыз ✅', 'Эми колдонмодон велосипед ижарага ала аласыз.', 'info', 'rent-registered');
  end if;
end $$;
revoke all on function public.admin_rent_register(uuid, jsonb) from public, anon;
grant execute on function public.admin_rent_register(uuid, jsonb) to authenticated;

-- Кардар «Админге кабар берүү» басат → ижара админдерине Gmail'и менен билдирме барат
create or replace function public.request_rent_registration()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  em text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select email into em from auth.users where id = uid;
  perform public.notify_admins('Ижарага каттоо сурамы', coalesce(em, '') || ' — ижарага каттап коюңуз',
    '/admin/rent-register?email=' || coalesce(em, ''), 'rentreg-' || uid::text || '-' || to_char(now(), 'YYYYMMDD'));
end $$;
revoke all on function public.request_rent_registration() from public, anon;
grant execute on function public.request_rent_registration() to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Велосипедди кабыл алуу: фото отчет (милдеттүү), карыз алындыбы/кайда которулду, ким кабыл алды — баары тарыхта
alter table public.rental_requests add column if not exists return_photos text[] not null default '{}';
alter table public.rental_requests add column if not exists return_by uuid;
alter table public.rental_requests add column if not exists return_staff text not null default '';
alter table public.rental_requests add column if not exists debt_before integer not null default 0;
alter table public.rental_requests add column if not exists debt_paid integer not null default 0;
alter table public.rental_requests add column if not exists debt_method text not null default '';
alter table public.rental_requests add column if not exists debt_receipt text;
alter table public.rental_requests add column if not exists balance_after integer;

create or replace function public.admin_rent_return_full(p_id uuid, p_electronics integer, p_mechanics integer, p_lost integer,
  p_battery boolean, p_note text, p_report jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rental_requests;
  photos text[];
  charged integer;
  bal integer;
  debt integer := 0;
  paid integer := 0;
  method text := coalesce(p_report->>'debt_method', '');
  receipt text := nullif(p_report->>'debt_receipt', '');
  staff text;
  after integer;
begin
  if not public.is_rent_admin() then raise exception 'rent admin only'; end if;
  select * into r from public.rental_requests where id = p_id;
  if r.id is null or r.status <> 'active' then raise exception 'not_active'; end if;
  select coalesce(array_agg(x), '{}') into photos
    from jsonb_array_elements_text(coalesce(p_report->'photos', '[]'::jsonb)) x where x <> '';
  if coalesce(array_length(photos, 1), 0) < 2 then raise exception 'photos_required'; end if;

  charged := public.admin_rent_return(p_id, p_electronics, p_mechanics, p_lost, p_battery, p_note);

  if r.user_id is not null then
    bal := public.wallet_balance_of(r.user_id);
    debt := greatest(-bal, 0);
    if debt > 0 then
      if method not in ('cash', 'mbank', 'odengi', 'bank', 'deposit', 'unpaid') then raise exception 'debt_answer_required'; end if;
      if method <> 'unpaid' then
        paid := greatest(coalesce((p_report->>'debt_paid')::integer, 0), 0);
        if paid <= 0 then raise exception 'debt_amount_required'; end if;
        if method in ('mbank', 'odengi', 'bank') and receipt is null then raise exception 'receipt_required'; end if;
        insert into public.wallet_tx (user_id, amount, kind, rental_id, note)
        values (r.user_id, paid, 'topup', r.id, left('Карыз төлөндү · ' || r.bike_name || ' · ' ||
          case method when 'cash' then 'накталай' when 'mbank' then 'MBank' when 'odengi' then 'O!Деньги'
            when 'bank' then 'банк' else 'депозиттен кармалды' end, 200));
      end if;
    end if;
    after := public.wallet_balance_of(r.user_id);
  end if;

  select coalesce(nullif(trim(p_report->>'staff'), ''), (select email from auth.users where id = auth.uid()), '') into staff;
  update public.rental_requests set
    return_photos = photos, return_by = auth.uid(), return_staff = left(staff, 80),
    debt_before = debt, debt_paid = paid, debt_method = case when debt > 0 then method else '' end,
    debt_receipt = case when debt > 0 then receipt end, balance_after = after
  where id = p_id;
  return jsonb_build_object('charged', charged, 'debt', debt, 'paid', paid, 'balance', after);
end $$;
revoke all on function public.admin_rent_return_full(uuid, integer, integer, integer, boolean, text, jsonb) from public, anon;
grant execute on function public.admin_rent_return_full(uuid, integer, integer, integer, boolean, text, jsonb) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Ижара велосипеддерин точкада ремонттоо (QR скандап): запчасть, кызмат, мастер, ким төлөйт — өзүнчө эсеп жана тарых
alter table public.wallet_tx drop constraint if exists wallet_tx_kind_check;
alter table public.wallet_tx add constraint wallet_tx_kind_check check (kind in ('topup', 'outcall', 'refund', 'adjust', 'rent', 'damage', 'listing', 'repair'));

create table if not exists public.bike_repairs (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  bike_id     text not null,
  bike_name   text not null default '',
  branch      text not null default '',
  master      text not null default '',
  parts       jsonb not null default '[]'::jsonb,   -- [{name, price, qty}]
  services    jsonb not null default '[]'::jsonb,   -- [{name, price}]
  total       integer not null default 0,
  payer       text not null check (payer in ('renter', 'owner')),
  rental_id   uuid,
  user_id     uuid,
  renter_name text not null default '',
  paid_now    integer not null default 0,
  paid_method text not null default '',
  debt_added  integer not null default 0,
  note        text not null default '',
  created_by  uuid,
  staff       text not null default ''
);
create index if not exists bike_repairs_bike on public.bike_repairs (bike_id, created_at desc);
create index if not exists bike_repairs_created on public.bike_repairs (created_at desc);
alter table public.bike_repairs enable row level security;
drop policy if exists "bike_repairs read" on public.bike_repairs;
-- Башкы жана ижара админдери баарын, точка — өз точкасынын ремонтторун гана көрөт
create policy "bike_repairs read" on public.bike_repairs for select to authenticated using (
  exists (select 1 from public.admins a where a.user_id = auth.uid()
    and (a.role in ('all', 'rent') or (a.role = 'branch' and a.branch = bike_repairs.branch))));

-- Өнөктөштүн велосипеди (жарыя) да ремонттолот: «ээси төлөйт» болсо — суммасы өнөктөштүн кирешесинен кармалат
alter table public.bike_repairs add column if not exists listing_id uuid;
alter table public.bike_repairs add column if not exists booking_id uuid;
alter table public.bike_repairs add column if not exists owner_id uuid;
alter table public.bike_repairs add column if not exists deducted integer not null default 0;

create table if not exists public.partner_deductions (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  listing_id  uuid,
  repair_id   uuid references public.bike_repairs (id) on delete set null,
  amount      integer not null check (amount > 0 and amount <= 10000000),
  note        text not null default '' check (char_length(note) <= 300),
  created_by  uuid default auth.uid()
);
create index if not exists partner_deductions_owner on public.partner_deductions (owner_id, created_at desc);
alter table public.partner_deductions enable row level security;
drop policy if exists "deductions read" on public.partner_deductions;
create policy "deductions read" on public.partner_deductions for select to authenticated using (owner_id = auth.uid() or public.is_admin());

create or replace function public.admin_bike_repair_add(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me public.admins;
  br text;
  parts jsonb := '[]'::jsonb;
  servs jsonb := '[]'::jsonb;
  tot integer := 0;
  payer text := coalesce(p->>'payer', '');
  r public.rental_requests;
  lst public.listings;
  bk public.listing_bookings;
  cust uuid;
  cust_name text := '';
  paid integer := greatest(coalesce((p->>'paid_now')::integer, 0), 0);
  method text := coalesce(p->>'paid_method', '');
  debt integer := 0;
  rid uuid;
  bid text := coalesce(p->>'bike_id', '');
  bname text := left(coalesce(p->>'bike_name', ''), 80);
begin
  select * into me from public.admins where user_id = auth.uid();
  if me.user_id is null or me.role not in ('all', 'rent', 'branch') then raise exception 'repair admin only'; end if;
  br := case when me.role = 'branch' then me.branch else left(trim(coalesce(p->>'branch', '')), 80) end;
  if br = '' then raise exception 'branch required'; end if;
  if coalesce(trim(p->>'master'), '') = '' then raise exception 'master required'; end if;
  if payer not in ('renter', 'owner') then raise exception 'payer required'; end if;

  -- Өнөктөштүн велосипеди: жарыядан ээсин жана азыркы ижарачыны табабыз
  if coalesce(p->>'listing_id', '') <> '' then
    select * into lst from public.listings where id = (p->>'listing_id')::uuid and kind = 'rent';
    if lst.id is null then raise exception 'listing not found'; end if;
    bid := 'L:' || lst.id::text;
    bname := left(lst.title, 80);
  end if;
  if bid = '' then raise exception 'bike required'; end if;

  -- Саптарды тазалап, сумманы серверде эсептейбиз
  select coalesce(jsonb_agg(jsonb_build_object('name', left(trim(x->>'name'), 80), 'price', greatest(coalesce((x->>'price')::integer, 0), 0),
           'qty', greatest(coalesce((x->>'qty')::integer, 1), 1))), '[]'::jsonb)
    into parts from jsonb_array_elements(coalesce(p->'parts', '[]'::jsonb)) x where coalesce(trim(x->>'name'), '') <> '';
  select coalesce(jsonb_agg(jsonb_build_object('name', left(trim(x->>'name'), 80), 'price', greatest(coalesce((x->>'price')::integer, 0), 0))), '[]'::jsonb)
    into servs from jsonb_array_elements(coalesce(p->'services', '[]'::jsonb)) x where coalesce(trim(x->>'name'), '') <> '';
  if jsonb_array_length(parts) + jsonb_array_length(servs) = 0 then raise exception 'empty repair'; end if;
  select coalesce(sum((x->>'price')::integer * (x->>'qty')::integer), 0) into tot from jsonb_array_elements(parts) x;
  tot := tot + coalesce((select sum((x->>'price')::integer) from jsonb_array_elements(servs) x), 0);

  if payer = 'renter' then
    if lst.id is not null then
      select * into bk from public.listing_bookings where listing_id = lst.id and status = 'taken' order by started_at desc nulls last limit 1;
      if bk.id is null then raise exception 'no active renter'; end if;
      cust := bk.user_id; cust_name := coalesce(nullif(bk.customer_name, ''), (select full_name from public.profiles where id = bk.user_id), '');
    else
      select * into r from public.rental_requests where bike_id = bid and status = 'active' order by started_at desc nulls last limit 1;
      if r.id is null then raise exception 'no active renter'; end if;
      cust := r.user_id; cust_name := coalesce(r.name, '');
    end if;
    if paid > tot then paid := tot; end if;
    if paid > 0 and method not in ('cash', 'mbank', 'odengi', 'bank') then raise exception 'paid method required'; end if;
    debt := tot - paid;
    if debt > 0 and cust is null then raise exception 'renter has no account'; end if;
    if cust is not null and tot > 0 then
      insert into public.wallet_tx (user_id, amount, kind, rental_id, booking_id, note)
      values (cust, -tot, 'repair', r.id, bk.id, left('Ремонт: ' || bname || ' · ' || br, 200));
      if paid > 0 then
        insert into public.wallet_tx (user_id, amount, kind, rental_id, booking_id, note)
        values (cust, paid, 'topup', r.id, bk.id, left('Ремонт төлөндү · ' || br, 200));
      end if;
      perform public.notify_user(cust, 'Ремонт · ' || bname,
        concat_ws(' · ', tot || ' сом', case when paid > 0 then 'төлөндү: ' || paid || ' сом' end,
          case when debt > 0 then 'карыз: ' || debt || ' сом' end, 'балансыңыз: ' || public.wallet_balance_of(cust) || ' сом'), 'rent');
    end if;
  else
    paid := 0; method := '';
  end if;

  insert into public.bike_repairs (bike_id, bike_name, branch, master, parts, services, total, payer, rental_id, user_id, renter_name,
    paid_now, paid_method, debt_added, note, created_by, staff, listing_id, booking_id, owner_id, deducted)
  values (bid, bname, br, left(trim(p->>'master'), 80), parts, servs, tot, payer, r.id, cust, cust_name,
    paid, case when paid > 0 then method else '' end, debt, left(coalesce(p->>'note', ''), 500), auth.uid(),
    coalesce((select email from auth.users where id = auth.uid()), ''), lst.id, bk.id, lst.user_id,
    case when payer = 'owner' and lst.id is not null then tot else 0 end)
  returning id into rid;

  -- Ээси төлөйт + өнөктөштүн велосипеди → кирешесинен кармалат
  if payer = 'owner' and lst.id is not null and tot > 0 then
    insert into public.partner_deductions (owner_id, listing_id, repair_id, amount, note)
    values (lst.user_id, lst.id, rid, tot, left('Ремонт: ' || bname || ' · ' || br, 300));
    perform public.notify_user(lst.user_id, 'Ремонт · ' || bname,
      tot || ' сом кирешеңизден кармалды · ' || br || ' · «Менин кирешем» бөлүмүндө', 'info');
  end if;

  return jsonb_build_object('id', rid, 'total', tot, 'paid', paid, 'debt', debt,
    'deducted', case when payer = 'owner' and lst.id is not null then tot else 0 end,
    'balance', case when cust is not null then public.wallet_balance_of(cust) end);
end $$;
revoke all on function public.admin_bike_repair_add(jsonb) from public, anon;
grant execute on function public.admin_bike_repair_add(jsonb) to authenticated;

-- Өнөктөштүн отчету: ремонт үчүн кармалгандар кошулду (тиешелүү = киреше − төлөндү − кармалды)
create or replace function public.partner_report(p_owner uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  o uuid := coalesce(p_owner, auth.uid());
  m date := date_trunc('month', (now() at time zone 'Asia/Bishkek'))::date;
begin
  if o is null or not (o = auth.uid() or public.is_admin()) then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'commission', public.partner_commission(),
    'bikes', coalesce((
      select jsonb_agg(x order by x->>'title') from (
        select jsonb_build_object(
          'listing_id', l.id, 'title', l.title, 'status', l.status, 'price', l.price, 'period', l.period,
          'days', count(e.id), 'gross', coalesce(sum(e.gross), 0), 'net', coalesce(sum(e.net), 0),
          'month_days', count(e.id) filter (where e.day >= m),
          'month_gross', coalesce(sum(e.gross) filter (where e.day >= m), 0),
          'month_net', coalesce(sum(e.net) filter (where e.day >= m), 0),
          'renting', exists (select 1 from public.listing_bookings b where b.listing_id = l.id and b.status = 'taken')
        ) x
        from public.listings l left join public.partner_earnings e on e.listing_id = l.id
        where l.user_id = o and l.kind = 'rent'
        group by l.id
      ) s), '[]'::jsonb),
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object('week', w, 'days', days, 'gross', gross, 'commission', com, 'net', net) order by w desc) from (
        select date_trunc('week', day)::date w, count(*) days, sum(gross) gross, sum(commission) com, sum(net) net
        from public.partner_earnings where owner_id = o group by 1 order by 1 desc limit 12
      ) s), '[]'::jsonb),
    'months', coalesce((
      select jsonb_agg(jsonb_build_object('month', mo, 'days', days, 'gross', gross, 'commission', com, 'net', net) order by mo desc) from (
        select date_trunc('month', day)::date mo, count(*) days, sum(gross) gross, sum(commission) com, sum(net) net
        from public.partner_earnings where owner_id = o group by 1 order by 1 desc limit 12
      ) s), '[]'::jsonb),
    'total_net', coalesce((select sum(net) from public.partner_earnings where owner_id = o), 0),
    'total_paid', coalesce((select sum(amount) from public.partner_payouts where owner_id = o), 0),
    'total_deducted', coalesce((select sum(amount) from public.partner_deductions where owner_id = o), 0),
    'deductions', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'created_at', d.created_at, 'amount', d.amount, 'note', d.note,
        'master', br.master, 'branch', br.branch, 'parts', br.parts, 'services', br.services) order by d.created_at desc)
      from public.partner_deductions d left join public.bike_repairs br on br.id = d.repair_id where d.owner_id = o), '[]'::jsonb),
    'payouts', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'created_at', created_at, 'amount', amount, 'period_from', period_from, 'period_to', period_to, 'screenshot', screenshot, 'note', note) order by created_at desc)
      from public.partner_payouts where owner_id = o), '[]'::jsonb)
  );
end $$;
revoke all on function public.partner_report(uuid) from public, anon;
grant execute on function public.partner_report(uuid) to authenticated;

-- Админ: партнерлор — кармалганы да (жаңы тилке)
drop function if exists public.admin_partners();
create or replace function public.admin_partners()
returns table (owner_id uuid, name text, phone text, bikes bigint, renting bigint, total_net bigint, total_paid bigint, week_net bigint, total_deducted bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query
  select o.uid, coalesce(p.full_name, ''), coalesce(nullif(p.phone, ''), (select l2.phone from public.listings l2 where l2.user_id = o.uid order by l2.created_at desc limit 1), ''),
    (select count(*) from public.listings l where l.user_id = o.uid and l.kind = 'rent'),
    (select count(*) from public.listing_bookings b where b.owner_id = o.uid and b.status = 'taken'),
    coalesce((select sum(e.net) from public.partner_earnings e where e.owner_id = o.uid), 0)::bigint,
    coalesce((select sum(x.amount) from public.partner_payouts x where x.owner_id = o.uid), 0)::bigint,
    coalesce((select sum(e.net) from public.partner_earnings e where e.owner_id = o.uid and e.day >= date_trunc('week', (now() at time zone 'Asia/Bishkek'))::date), 0)::bigint,
    coalesce((select sum(d.amount) from public.partner_deductions d where d.owner_id = o.uid), 0)::bigint
  from (select distinct l.user_id uid from public.listings l where l.kind = 'rent') o
  left join public.profiles p on p.id = o.uid;
end $$;
revoke all on function public.admin_partners() from public, anon;
grant execute on function public.admin_partners() to authenticated;
