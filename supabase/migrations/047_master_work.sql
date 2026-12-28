-- Мастерлердин иши: пайызы, төлөм реквизити (QR), админ которгон акча, жумушка келген убакыт, выезд.
--   • Ар бир мастердин өз пайызы: мастерге = кызматтардын (услуга) суммасы × пайыз. Запчасть кирбейт.
--   • Мастердин банкы жана QR'и — админ ушул QR'ге которот. Которгон акча тарыхка жазылат.
--   • «Жумушка чыктым» — админге саат канчада келгени көрүнөт (билдирме да барат). «Жумуштан кеттим» да бар.
--   • «Выездге чыгуу» — мастер өзү күйгүзүп/өчүрөт.
-- 046 иштетилгенден кийин иштетиңиз. Кайра иштетсе зыяны жок.

-- Кирген мастердин ID'си (админ панелдеги Gmail аккаунту)
create or replace function public.my_admin_master_id()
returns text
language sql
stable
security definer
set search_path = public
as $$ select master_id from public.admins where user_id = auth.uid() and role = 'branch' and master_id is not null; $$;
revoke all on function public.my_admin_master_id() from public;
grant execute on function public.my_admin_master_id() to authenticated;

-- Админ (точка/мастер эмес)
create or replace function public.is_office_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select exists (select 1 from public.admins where user_id = auth.uid() and role in ('all', 'rent', 'shop')); $$;
revoke all on function public.is_office_admin() from public;
grant execute on function public.is_office_admin() to authenticated;

-- Мастерлердин тизмесин точка/мастер аккаунту өзгөртө албайт (мурда is_admin() жетчү)
drop policy if exists "masters write" on public.masters;
create policy "masters write" on public.masters for all to authenticated using (public.is_office_admin()) with check (public.is_office_admin());

-- 1) Пайыз жана төлөм реквизити (кардарларга көрүнбөйт)
create table if not exists public.master_pay (
  master_id  text primary key references public.masters (id) on delete cascade,
  percent    integer not null default 50 check (percent between 0 and 100),
  bank       text not null default '' check (char_length(bank) <= 60),
  account    text not null default '' check (char_length(account) <= 60),
  qr_url     text not null default '' check (char_length(qr_url) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.master_pay enable row level security;
drop policy if exists "master pay read" on public.master_pay;
drop policy if exists "master pay admin" on public.master_pay;
create policy "master pay read" on public.master_pay for select to authenticated using (public.is_office_admin() or master_id = public.my_admin_master_id());
create policy "master pay admin" on public.master_pay for all to authenticated using (public.is_office_admin()) with check (public.is_office_admin());

-- Мастер өз банкын/QR'ин өзү коёт (пайызды админ гана өзгөртөт)
create or replace function public.master_pay_set_self(p_bank text, p_account text, p_qr text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare mid text := public.my_admin_master_id();
begin
  if mid is null then raise exception 'master only'; end if;
  insert into public.master_pay (master_id, bank, account, qr_url) values (mid, left(coalesce(p_bank, ''), 60), left(coalesce(p_account, ''), 60), left(coalesce(p_qr, ''), 500))
  on conflict (master_id) do update set bank = excluded.bank, account = excluded.account, qr_url = excluded.qr_url, updated_at = now();
end $$;
revoke all on function public.master_pay_set_self(text, text, text) from public, anon;
grant execute on function public.master_pay_set_self(text, text, text) to authenticated;

-- 2) Админ мастерге которгон акча
create table if not exists public.master_payouts (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  master_id  text not null references public.masters (id) on delete cascade,
  amount     integer not null check (amount > 0 and amount <= 10000000),
  method     text not null default '' check (char_length(method) <= 60),
  note       text not null default '' check (char_length(note) <= 300),
  created_by uuid,
  staff      text not null default ''
);
create index if not exists master_payouts_master on public.master_payouts (master_id, created_at desc);
alter table public.master_payouts enable row level security;
drop policy if exists "master payouts read" on public.master_payouts;
create policy "master payouts read" on public.master_payouts for select to authenticated using (public.is_office_admin() or master_id = public.my_admin_master_id());

create or replace function public.admin_master_payout_add(p_master text, p_amount integer, p_method text, p_note text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  rid uuid;
  mail text;
  uid uuid;
begin
  if not public.is_office_admin() then raise exception 'admin only'; end if;
  if not exists (select 1 from public.masters where id = p_master) then raise exception 'master not found'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'amount required'; end if;
  select email into mail from auth.users where id = auth.uid();
  insert into public.master_payouts (master_id, amount, method, note, created_by, staff)
  values (p_master, p_amount, left(coalesce(p_method, ''), 60), left(coalesce(p_note, ''), 300), auth.uid(), coalesce(mail, ''))
  returning id into rid;
  select user_id into uid from public.admins where master_id = p_master;
  perform public.notify_user(uid, '💸 Акча которулду', p_amount || ' сом которулду' || case when coalesce(p_method, '') <> '' then ' · ' || p_method else '' end ||
    case when coalesce(p_note, '') <> '' then ' · ' || p_note else '' end, 'payment');
  return rid;
end $$;
revoke all on function public.admin_master_payout_add(text, integer, text, text) from public, anon;
grant execute on function public.admin_master_payout_add(text, integer, text, text) to authenticated;

create or replace function public.admin_master_payout_delete(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_main_admin() then raise exception 'main admin only'; end if;
  delete from public.master_payouts where id = p_id;
end $$;
revoke all on function public.admin_master_payout_delete(uuid) from public, anon;
grant execute on function public.admin_master_payout_delete(uuid) to authenticated;

-- 3) Жумушка чыгуу / кетүү (Бишкек убактысы менен күнүнө бир жазуу)
create table if not exists public.master_shifts (
  id         uuid primary key default gen_random_uuid(),
  master_id  text not null references public.masters (id) on delete cascade,
  day        date not null,
  started_at timestamptz not null default now(),
  ended_at   timestamptz,
  branch     text not null default '',
  unique (master_id, day)
);
create index if not exists master_shifts_day on public.master_shifts (day desc);
alter table public.master_shifts enable row level security;
drop policy if exists "master shifts read" on public.master_shifts;
create policy "master shifts read" on public.master_shifts for select to authenticated using (public.is_admin() and (public.is_office_admin() or master_id = public.my_admin_master_id()));

create or replace function public.master_shift_start()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  mid text := public.my_admin_master_id();
  today date := (now() at time zone 'Asia/Bishkek')::date;
  t timestamptz;
  m public.masters;
begin
  if mid is null then raise exception 'master only'; end if;
  select started_at into t from public.master_shifts where master_id = mid and day = today;
  if t is not null then return t; end if;
  select * into m from public.masters where id = mid;
  insert into public.master_shifts (master_id, day, branch) values (mid, today, coalesce(m.branch, '')) returning started_at into t;
  perform public.notify_admins('👨‍🔧 ' || m.name || ' жумушка келди',
    to_char(t at time zone 'Asia/Bishkek', 'HH24:MI') || case when coalesce(m.branch, '') <> '' then ' · ' || m.branch else '' end, '/admin/master-work', 'shift-' || mid || '-' || today);
  return t;
end $$;
revoke all on function public.master_shift_start() from public, anon;
grant execute on function public.master_shift_start() to authenticated;

create or replace function public.master_shift_end()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  mid text := public.my_admin_master_id();
  today date := (now() at time zone 'Asia/Bishkek')::date;
  t timestamptz;
begin
  if mid is null then raise exception 'master only'; end if;
  update public.master_shifts set ended_at = now() where master_id = mid and day = today and ended_at is null returning ended_at into t;
  if t is null then raise exception 'no shift'; end if;
  return t;
end $$;
revoke all on function public.master_shift_end() from public, anon;
grant execute on function public.master_shift_end() to authenticated;

-- 4) Мастер өзү выездге чыгат / чыкпайт
create or replace function public.master_set_outcall(p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  mid text := public.my_admin_master_id();
  nm text;
begin
  if mid is null then raise exception 'master only'; end if;
  update public.masters set outcall = coalesce(p_on, false) where id = mid returning name into nm;
  perform public.notify_admins(case when p_on then '🚗 ' || nm || ' выездге чыкты' else '🏠 ' || nm || ' выездди өчүрдү' end,
    to_char(now() at time zone 'Asia/Bishkek', 'HH24:MI'), '/admin/master-work', null);
end $$;
revoke all on function public.master_set_outcall(boolean) from public, anon;
grant execute on function public.master_set_outcall(boolean) to authenticated;

-- Ремонттор: дүкөн админи да көрөт («Мастерлердин иши» барагы үчүн). Калганы 046'дагыдай.
drop policy if exists "bike_repairs read" on public.bike_repairs;
create policy "bike_repairs read" on public.bike_repairs for select to authenticated using (
  exists (select 1 from public.admins a where a.user_id = auth.uid()
    and (a.role in ('all', 'rent', 'shop')
         or (a.role = 'branch' and a.master_id is null and a.branch = bike_repairs.branch)
         or (a.role = 'branch' and a.master_id is not null and a.master_id = bike_repairs.master_id))));
