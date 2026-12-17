-- Админдердин ролдору: ижара панели менен дүкөн панели өзүнчө.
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
