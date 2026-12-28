-- Админдердин ролдору: ижара панели менен дүкөн панели өзүнчө. Ижарага каттоону админ жасайт (кардардан Gmail гана).
--   all  — башкы админ: экөөнү тең көрөт, админдерди башкарат (мурунку админдердин баары ушул)
--   rent — ижара админи: ижара панели гана, ижарага тиешелүү билдирмелер гана
--   shop — дүкөн админи: дүкөн панели гана (заказ, оңдоо, мастер ж.б.), дүкөнгө тиешелүү билдирмелер гана
-- Supabase → SQL Editor → ушул файлды толук коюп, Run басыңыз. Кайра иштетсе зыяны жок.

alter table public.admins add column if not exists role text not null default 'all';
alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins add constraint admins_role_check check (role in ('all', 'rent', 'shop'));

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
  where a.role = 'all' or public.admin_scope_of(p_title, p_link) in ('both', a.role)
  on conflict do nothing;
$$;
revoke all on function public.notify_admins(text, text, text, text) from public, anon, authenticated;

-- Админдер тизмеси ролу менен
drop function if exists public.admin_list();
create or replace function public.admin_list()
returns table (user_id uuid, login text, created_at timestamptz, role text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return query
    select a.user_id, coalesce(u.email, '')::text, a.created_at, a.role
    from public.admins a join auth.users u on u.id = a.user_id
    order by a.created_at;
end $$;
revoke all on function public.admin_list() from public, anon;
grant execute on function public.admin_list() to authenticated;

-- Админ кошуу ролу менен (башкы админ гана)
create or replace function public.admin_add(p_login text, p_role text)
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
  if p_role not in ('all', 'rent', 'shop') then raise exception 'bad role'; end if;
  if position('@' in p_login) > 0 then
    select id into uid from auth.users where lower(email) = lower(trim(p_login));
  else
    if left(digits, 1) = '0' then digits := substr(digits, 2); end if;
    if length(digits) = 9 then digits := '996' || digits; end if;
    select id into uid from auth.users where email = digits || '@phone.jorgo.app';
  end if;
  if uid is null then return false; end if;
  insert into public.admins (user_id, role) values (uid, p_role) on conflict (user_id) do update set role = excluded.role;
  return true;
end $$;
revoke all on function public.admin_add(text, text) from public, anon;
grant execute on function public.admin_add(text, text) to authenticated;

-- Эски бир аргументтүү версия (эски колдонмолор үчүн) — толук админ кошот, башкы админ гана
create or replace function public.admin_add(p_login text)
returns boolean
language sql
security definer
set search_path = public
as $$ select public.admin_add(p_login, 'all'); $$;
revoke all on function public.admin_add(text) from public, anon;
grant execute on function public.admin_add(text) to authenticated;

create or replace function public.admin_set_role(p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_main_admin() then raise exception 'main admin only'; end if;
  if p_role not in ('all', 'rent', 'shop') then raise exception 'bad role'; end if;
  if p_user = auth.uid() and p_role <> 'all' then raise exception 'cannot demote yourself'; end if;
  update public.admins set role = p_role where user_id = p_user;
end $$;
revoke all on function public.admin_set_role(uuid, text) from public, anon;
grant execute on function public.admin_set_role(uuid, text) to authenticated;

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
