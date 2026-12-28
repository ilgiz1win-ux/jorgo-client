-- Мастерлердин өз аккаунттары: ар бир мастер өз Gmail'и менен админ панелге кирип, велосипеддин QR'ин сканерлеп ремонт жазат.
--   • Мастер «точка» ролундагы админ болот + кайсы мастер экени (admins.master_id). Точкасы — мастердин точкасы.
--   • Ремонт ошол мастердин атына жазылат; мастер өз ремонтторун гана көрөт.
--   • Башкы админ мастердин барагында Gmail'ин жазат. Мастер али катталбаган болсо — чакыруу сакталат,
--     мастер биринчи жолу Gmail коду менен киргенде өзү кошулат.
-- 044 иштетилгенден кийин иштетиңиз. Кайра иштетсе зыяны жок.

alter table public.admins add column if not exists master_id text references public.masters (id) on delete set null;
create unique index if not exists admins_master_unique on public.admins (master_id) where master_id is not null;
alter table public.bike_repairs add column if not exists master_id text;

-- Чакыруулар (Gmail → мастер). Функциялар аркылуу гана.
create table if not exists public.admin_invites (
  email      text primary key check (email = lower(email) and position('@' in email) > 1),
  role       text not null default 'branch' check (role in ('branch')),
  branch     text not null default '',
  master_id  text references public.masters (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid
);
alter table public.admin_invites enable row level security;
revoke all on table public.admin_invites from anon, authenticated;

-- Кирген колдонуучунун Gmail'ине чакыруу болсо — админдер тизмесине кошулат
create or replace function public.admin_claim_invite()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  mail text;
  inv public.admin_invites;
begin
  if auth.uid() is null then return false; end if;
  select lower(email) into mail from auth.users where id = auth.uid();
  select * into inv from public.admin_invites where email = mail;
  if inv.email is null then return false; end if;
  -- Башка админ (толук/ижара/дүкөн) болсо — тийбейбиз
  if exists (select 1 from public.admins where user_id = auth.uid() and role <> 'branch') then
    delete from public.admin_invites where email = mail;
    return false;
  end if;
  delete from public.admins where master_id = inv.master_id and user_id <> auth.uid();
  insert into public.admins (user_id, role, branch, master_id) values (auth.uid(), 'branch', inv.branch, inv.master_id)
  on conflict (user_id) do update set role = 'branch', branch = excluded.branch, master_id = excluded.master_id;
  delete from public.admin_invites where email = mail;
  return true;
end $$;
revoke all on function public.admin_claim_invite() from public, anon;
grant execute on function public.admin_claim_invite() to authenticated;

-- Башкы админ: мастерге Gmail коюу ('added' — дароо кошулду, 'invited' — биринчи киргенде кошулат) же алып салуу (бош email → 'removed')
create or replace function public.admin_master_login_set(p_master text, p_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  mail text := lower(trim(coalesce(p_email, '')));
  br text;
  uid uuid;
begin
  if not public.is_main_admin() then raise exception 'main admin only'; end if;
  select branch into br from public.masters where id = p_master;
  if not found then raise exception 'master not found'; end if;
  delete from public.admins where master_id = p_master and role = 'branch';
  delete from public.admin_invites where master_id = p_master;
  if mail = '' then return 'removed'; end if;
  if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad email'; end if;
  if coalesce(trim(br), '') = '' then raise exception 'master branch required'; end if;
  select id into uid from auth.users where lower(email) = mail;
  if uid is not null then
    if exists (select 1 from public.admins where user_id = uid and role <> 'branch') then raise exception 'already admin'; end if;
    insert into public.admins (user_id, role, branch, master_id) values (uid, 'branch', left(br, 80), p_master)
    on conflict (user_id) do update set role = 'branch', branch = excluded.branch, master_id = excluded.master_id;
    return 'added';
  end if;
  insert into public.admin_invites (email, role, branch, master_id, created_by) values (mail, 'branch', left(br, 80), p_master, auth.uid())
  on conflict (email) do update set branch = excluded.branch, master_id = excluded.master_id, created_by = excluded.created_by, created_at = now();
  return 'invited';
end $$;
revoke all on function public.admin_master_login_set(text, text) from public, anon;
grant execute on function public.admin_master_login_set(text, text) to authenticated;

-- Админ: мастерлердин Gmail аккаунттары (state: 'active' же 'invited')
create or replace function public.admin_master_logins()
returns table (master_id text, email text, state text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return query
    select a.master_id, coalesce(u.email, '')::text, 'active'::text from public.admins a join auth.users u on u.id = a.user_id where a.master_id is not null
    union all
    select i.master_id, i.email, 'invited'::text from public.admin_invites i where i.master_id is not null;
end $$;
revoke all on function public.admin_master_logins() from public, anon;
grant execute on function public.admin_master_logins() to authenticated;

-- Кирген мастер: {id, name, branch} (мастер эмес болсо — null)
create or replace function public.my_admin_master()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('id', m.id, 'name', m.name, 'branch', a.branch)
  from public.admins a join public.masters m on m.id = a.master_id where a.user_id = auth.uid();
$$;
revoke all on function public.my_admin_master() from public;
grant execute on function public.my_admin_master() to authenticated;

-- Админдер тизмеси: мастер болсо — кайсы мастер
drop function if exists public.admin_list();
create or replace function public.admin_list()
returns table (user_id uuid, login text, created_at timestamptz, role text, branch text, master_id text, master_name text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return query
    select a.user_id, coalesce(u.email, '')::text, a.created_at, a.role, a.branch, a.master_id, m.name
    from public.admins a join auth.users u on u.id = a.user_id left join public.masters m on m.id = a.master_id
    order by a.created_at;
end $$;
revoke all on function public.admin_list() from public, anon;
grant execute on function public.admin_list() to authenticated;

-- Ролу өзгөрсө — мастерлиги алынат (точка ролунда калса — сакталат)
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
  update public.admins set role = p_role, branch = case when p_role = 'branch' then left(trim(p_branch), 80) else '' end,
    master_id = case when p_role = 'branch' then master_id end
  where user_id = p_user;
end $$;
revoke all on function public.admin_set_role(uuid, text, text) from public, anon;
grant execute on function public.admin_set_role(uuid, text, text) to authenticated;

-- Ремонттор: мастер өзүнүкүн гана, точка — өз точкасыныкын, башкы/ижара админ — баарын көрөт
drop policy if exists "bike_repairs read" on public.bike_repairs;
create policy "bike_repairs read" on public.bike_repairs for select to authenticated using (
  exists (select 1 from public.admins a where a.user_id = auth.uid()
    and (a.role in ('all', 'rent')
         or (a.role = 'branch' and a.master_id is null and a.branch = bike_repairs.branch)
         or (a.role = 'branch' and a.master_id is not null and a.master_id = bike_repairs.master_id))));

-- Ремонт жазуу: мастердин аккаунтунан болсо — мастердин аты автоматтык (044'дөгү функция, ушул гана өзгөрдү)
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
  mname text := left(trim(coalesce(p->>'master', '')), 80);
begin
  select * into me from public.admins where user_id = auth.uid();
  if me.user_id is null or me.role not in ('all', 'rent', 'branch') then raise exception 'repair admin only'; end if;
  br := case when me.role = 'branch' then me.branch else left(trim(coalesce(p->>'branch', '')), 80) end;
  if br = '' then raise exception 'branch required'; end if;
  -- Мастердин өз аккаунту: ремонт ошол мастердин атына жазылат (башканы тандай албайт)
  if me.master_id is not null then
    select left(name, 80) into mname from public.masters where id = me.master_id;
  end if;
  if coalesce(mname, '') = '' then raise exception 'master required'; end if;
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
    paid_now, paid_method, debt_added, note, created_by, staff, listing_id, booking_id, owner_id, deducted, master_id)
  values (bid, bname, br, mname, parts, servs, tot, payer, r.id, cust, cust_name,
    paid, case when paid > 0 then method else '' end, debt, left(coalesce(p->>'note', ''), 500), auth.uid(),
    coalesce((select email from auth.users where id = auth.uid()), ''), lst.id, bk.id, lst.user_id,
    case when payer = 'owner' and lst.id is not null then tot else 0 end, me.master_id)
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
