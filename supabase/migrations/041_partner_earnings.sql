-- Партнерлордун ижарасы: акы Jorgo балансы аркылуу, партнерге эсеп жана жумалык төлөм.
-- • Кардар Jorgo балансын толуктайт. Брондоо үчүн баланста 7 күндүк акча болушу керек (Jorgo'нун ижарасындагыдай).
-- • Ээси (же админ) «Берилди» дегенде ижара башталат: ошол күн акысыз, кийинки күндөн ар күнү күндүк баа балансынан алынат.
--   Күндүк баа: күнүнө — баасы; жумасына — баасы / 7; айына — баасы / 30.
-- • Ар бир алынган күн партнердун эсебине жазылат: жалпы сумма, Jorgo'нун үлүшү (settings.partner.commission, %), партнерге таза.
-- • «Велосипед кайтарылды» — ээси же админ басат: ижара бүтөт, жарыя кайра «Бош» болот.
-- • Админ партнерге акча которгондо төлөмдү скриншоту менен кошот → партнерге билдирме, скриншот ага көрүнөт.
-- • Ар дүйшөмбү партнерге жумалык отчет билдирмеси барат.
-- • Ээси GPS номерин өзгөртө алат (админге билдирме барат).
-- 040 иштетилгенден кийин иштетиңиз. Кайра иштетсе зыяны жок.

-- 0) Жөндөө: Jorgo'нун үлүшү (%). Демейки 20 — админ панелден өзгөртүлөт.
insert into public.settings (key, value) values ('partner', '{"commission": 20}'::jsonb) on conflict (key) do nothing;
create or replace function public.partner_commission()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select least(100, greatest(0, coalesce((select (value->>'commission')::int from public.settings where key = 'partner'), 20)));
$$;

-- 1) Брондоого ижара маалыматы
alter table public.listing_bookings drop constraint if exists listing_bookings_status_check;
alter table public.listing_bookings add constraint listing_bookings_status_check check (status in ('requested', 'taken', 'returned', 'refused', 'cancelled'));
alter table public.listing_bookings add column if not exists daily_price  integer check (daily_price is null or daily_price between 0 and 100000);
alter table public.listing_bookings add column if not exists started_at   timestamptz;
alter table public.listing_bookings add column if not exists charged_days integer not null default 0;
alter table public.listing_bookings add column if not exists returned_at  timestamptz;

alter table public.wallet_tx add column if not exists booking_id uuid references public.listing_bookings (id) on delete set null;

-- Даректи кайтарылган ижаранын кардары да көрө берет (эски брондоо) — өзгөрүүсүз.
-- Жарыянын күндүк баасы
create or replace function public.listing_daily_price(p_listing uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case l.period when 'week' then round(l.price / 7.0)::int when 'month' then round(l.price / 30.0)::int else l.price end
  from public.listings l where l.id = p_listing;
$$;

-- 2) Партнердун эсеби: ар бир алынган күн
create table if not exists public.partner_earnings (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  booking_id  uuid not null references public.listing_bookings (id) on delete cascade,
  listing_id  uuid not null references public.listings (id) on delete cascade,
  owner_id    uuid not null references auth.users (id) on delete cascade,
  day         date not null,
  gross       integer not null check (gross >= 0),
  commission  integer not null check (commission >= 0),
  net         integer not null check (net >= 0),
  unique (booking_id, day)
);
create index if not exists partner_earnings_owner on public.partner_earnings (owner_id, day desc);
alter table public.partner_earnings enable row level security;
drop policy if exists "earnings read" on public.partner_earnings;
create policy "earnings read" on public.partner_earnings for select to authenticated using (owner_id = auth.uid() or public.is_admin());

-- 3) Партнерге төлөмдөр (админ кошот, скриншот менен)
create table if not exists public.partner_payouts (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  amount      integer not null check (amount > 0 and amount <= 10000000),
  period_from date,
  period_to   date,
  screenshot  text check (screenshot is null or char_length(screenshot) <= 300), -- documents бакети: <owner_id>/payout-...
  note        text not null default '' check (char_length(note) <= 300),
  created_by  uuid default auth.uid()
);
create index if not exists partner_payouts_owner on public.partner_payouts (owner_id, created_at desc);
alter table public.partner_payouts enable row level security;
drop policy if exists "payouts read" on public.partner_payouts;
create policy "payouts read" on public.partner_payouts for select to authenticated using (owner_id = auth.uid() or public.is_admin());

-- Админ партнердун папкасына скриншот жүктөй алат (партнер өз папкасын окуйт — 008'деги саясат)
drop policy if exists "documents admin upload" on storage.objects;
create policy "documents admin upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.is_admin());

-- 4) Брондоо: баланста 7 күндүк акча (Jorgo'нун ижарасындагыдай)
create or replace function public.listing_bookings_balance_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare price integer := public.listing_daily_price(new.listing_id);
begin
  if price is not null and price > 0 and public.wallet_balance_of(new.user_id) < price * public.rent_min_days() then
    raise exception 'rent_low_balance';
  end if;
  new.daily_price := price;
  return new;
end $$;
drop trigger if exists listing_bookings_balance_check on public.listing_bookings;
create trigger listing_bookings_balance_check before insert on public.listing_bookings
  for each row execute function public.listing_bookings_balance_check();

-- 5) Күнүмдүк акы: кардардын балансынан алып, партнердун эсебине жазат
create or replace function public.partner_bill_one(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.listing_bookings;
  t text;
  until_day date;
  d date;
  pct integer := public.partner_commission();
  com integer;
begin
  select * into b from public.listing_bookings where id = p_id for update;
  if b.id is null or b.started_at is null or b.daily_price is null or b.daily_price <= 0 then return; end if;
  if b.status not in ('taken', 'returned') then return; end if;
  until_day := coalesce((b.returned_at at time zone 'Asia/Bishkek')::date, (now() at time zone 'Asia/Bishkek')::date);
  select title into t from public.listings where id = b.listing_id;
  while (b.started_at at time zone 'Asia/Bishkek')::date + b.charged_days < until_day loop
    b.charged_days := b.charged_days + 1;
    d := (b.started_at at time zone 'Asia/Bishkek')::date + b.charged_days;
    insert into public.wallet_tx (user_id, amount, kind, booking_id, note, created_by)
    values (b.user_id, -b.daily_price, 'rent', b.id, left(coalesce(t, 'Ижара') || ' · ' || to_char(d, 'DD.MM'), 200), null);
    com := round(b.daily_price * pct / 100.0)::int;
    insert into public.partner_earnings (booking_id, listing_id, owner_id, day, gross, commission, net)
    values (b.id, b.listing_id, b.owner_id, d, b.daily_price, com, b.daily_price - com)
    on conflict (booking_id, day) do nothing;
  end loop;
  update public.listing_bookings set charged_days = b.charged_days where id = b.id;
  if b.status = 'taken' and public.wallet_balance_of(b.user_id) < b.daily_price then
    perform public.notify_user(b.user_id, 'Ижара: балансты толуктаңыз', coalesce(t, '') || ' · күнүнө ' || b.daily_price || ' сом', 'reminder',
      'prent-low-' || b.id || '-' || (now() at time zone 'Asia/Bishkek')::date);
  end if;
end $$;
revoke all on function public.partner_bill_one(uuid) from public, anon, authenticated;

create or replace function public.partner_bill_all()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare r record; n integer := 0;
begin
  for r in select id from public.listing_bookings where status = 'taken' and started_at is not null loop
    perform public.partner_bill_one(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.partner_bill_all() from public, anon, authenticated;

-- 6) Абалды өзгөртүү: «Берилди» ижараны баштайт; жаңы «returned» (кайтарылды)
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
  price integer;
begin
  select * into b from public.listing_bookings where id = p_booking;
  if b.id is null then raise exception 'not_found'; end if;
  select title into t from public.listings where id = b.listing_id;
  -- Кайтарылды: ээси же админ, ижарадагы брондоо
  if p_status = 'returned' then
    if not (uid = b.owner_id or public.is_admin()) then raise exception 'forbidden'; end if;
    if b.status <> 'taken' then raise exception 'bad_status'; end if;
    update public.listing_bookings set returned_at = now(), updated_at = now() where id = b.id;
    perform public.partner_bill_one(b.id);
    update public.listing_bookings set status = 'returned', note = left(coalesce(p_note, ''), 300), updated_at = now() where id = b.id;
    update public.listings set status = 'active' where id = b.listing_id and status = 'sold';
    perform public.notify_user(b.user_id, 'Ижара бүттү', coalesce(t, '') || ' · велосипед кайтарылды. Рахмат!', 'info');
    return;
  end if;
  if b.status <> 'requested' then raise exception 'bad_status'; end if;
  if uid = b.user_id and p_status = 'refused' then
    update public.listing_bookings set status = 'refused', customer_phone = '', note = left(coalesce(p_note, ''), 300), updated_at = now() where id = b.id;
    perform public.notify_user(b.owner_id, 'Кардар ижарадан баш тартты',
      left(coalesce(t, ''), 60) || case when coalesce(p_note, '') <> '' then ' · ' || left(p_note, 120) else '' end, 'info');
  elsif (uid = b.owner_id or public.is_admin()) and p_status in ('taken', 'cancelled') then
    if p_status = 'taken' then
      price := coalesce(b.daily_price, public.listing_daily_price(b.listing_id));
      if price > 0 and public.wallet_balance_of(b.user_id) < price then raise exception 'customer_low_balance'; end if;
      update public.listing_bookings set status = 'taken', daily_price = price, started_at = now(), charged_days = 0,
        note = left(coalesce(p_note, ''), 300), updated_at = now() where id = b.id;
      update public.listings set status = 'sold' where id = b.listing_id and status = 'active';
      perform public.notify_user(b.user_id, 'Ижара башталды 🔑',
        coalesce(t, '') || ' · күнүнө ' || price || ' сом Jorgo балансыңыздан алынат (бүгүн акысыз).', 'info');
      perform public.notify_user(x.user_id, 'Велосипед башка кардарга берилди', left(coalesce(t, ''), 80), 'info')
        from public.listing_bookings x where x.listing_id = b.listing_id and x.status = 'requested' and x.id <> b.id;
      update public.listing_bookings set status = 'cancelled', customer_phone = '', updated_at = now()
        where listing_id = b.listing_id and status = 'requested' and id <> b.id;
    else
      update public.listing_bookings set status = 'cancelled', customer_phone = '', note = left(coalesce(p_note, ''), 300), updated_at = now() where id = b.id;
      perform public.notify_user(b.user_id, 'Ижара брондоосу жокко чыгарылды',
        left(coalesce(t, ''), 60) || case when coalesce(p_note, '') <> '' then ' · ' || left(p_note, 120) else '' end, 'info');
    end if;
  else
    raise exception 'forbidden';
  end if;
end $$;
revoke all on function public.set_booking_status(uuid, text, text) from public, anon;
grant execute on function public.set_booking_status(uuid, text, text) to authenticated;

-- Ээси жарыяны «Бош» кылып кайра коё албайт, эгер ижара жүрүп жатса (адегенде «Кайтарылды» басат)
create or replace function public.listings_rent_active_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kind = 'rent' and new.status = 'active' and old.status = 'sold'
     and exists (select 1 from public.listing_bookings where listing_id = new.id and status = 'taken') then
    new.status := old.status;
  end if;
  return new;
end $$;
drop trigger if exists listings_rent_active_guard on public.listings;
create trigger listings_rent_active_guard before update on public.listings
  for each row execute function public.listings_rent_active_guard();

-- 7) Отчет: партнердун өзү же админ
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
    'payouts', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'created_at', created_at, 'amount', amount, 'period_from', period_from, 'period_to', period_to, 'screenshot', screenshot, 'note', note) order by created_at desc)
      from public.partner_payouts where owner_id = o), '[]'::jsonb)
  );
end $$;
revoke all on function public.partner_report(uuid) from public, anon;
grant execute on function public.partner_report(uuid) to authenticated;

-- Админ: бардык партнерлор жана карызы
create or replace function public.admin_partners()
returns table (owner_id uuid, name text, phone text, bikes bigint, renting bigint, total_net bigint, total_paid bigint, week_net bigint)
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
    coalesce((select sum(e.net) from public.partner_earnings e where e.owner_id = o.uid and e.day >= date_trunc('week', (now() at time zone 'Asia/Bishkek'))::date), 0)::bigint
  from (select distinct l.user_id uid from public.listings l where l.kind = 'rent') o
  left join public.profiles p on p.id = o.uid;
end $$;
revoke all on function public.admin_partners() from public, anon;
grant execute on function public.admin_partners() to authenticated;

-- Админ: төлөм кошуу (скриншот менен) → партнерге билдирме
create or replace function public.admin_add_payout(p_owner uuid, p_amount integer, p_screenshot text, p_note text default '', p_from date default null, p_to date default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare new_id uuid;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_screenshot is not null and p_screenshot not like p_owner::text || '/%' and p_screenshot not like 'data:%' then raise exception 'bad_screenshot'; end if;
  insert into public.partner_payouts (owner_id, amount, period_from, period_to, screenshot, note)
  values (p_owner, p_amount, p_from, p_to, nullif(p_screenshot, ''), left(coalesce(p_note, ''), 300))
  returning id into new_id;
  perform public.notify_user(p_owner, 'Jorgo сизге акча которду 💸',
    p_amount || ' сом' || case when p_from is not null then ' · ' || to_char(p_from, 'DD.MM') || '–' || to_char(coalesce(p_to, p_from), 'DD.MM') else '' end || ' · скриншоту «Менин кирешем» бөлүмүндө', 'info');
  return new_id;
end $$;
revoke all on function public.admin_add_payout(uuid, integer, text, text, date, date) from public, anon;
grant execute on function public.admin_add_payout(uuid, integer, text, text, date, date) to authenticated;

-- 8) Ар дүйшөмбү: өткөн жуманын отчету партнерге
create or replace function public.partner_weekly_reports()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record; n integer := 0;
  wk date := date_trunc('week', (now() at time zone 'Asia/Bishkek'))::date - 7;
begin
  for r in
    select owner_id, count(*) days, sum(gross) gross, sum(net) net from public.partner_earnings
    where day >= wk and day < wk + 7 group by owner_id
  loop
    perform public.notify_user(r.owner_id, 'Жумалык отчет 📊',
      to_char(wk, 'DD.MM') || '–' || to_char(wk + 6, 'DD.MM') || ': ' || r.days || ' күн иштеди, ' || r.gross || ' сом, сизге ' || r.net || ' сом.',
      'info', 'pweek-' || r.owner_id || '-' || wk);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.partner_weekly_reports() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('jorgo-partner-billing', '15 18 * * *', 'select public.partner_bill_all()');
  perform cron.schedule('jorgo-partner-billing-morning', '5 3 * * *', 'select public.partner_bill_all()');
  perform cron.schedule('jorgo-partner-weekly', '0 4 * * 1', 'select public.partner_weekly_reports()');
exception when others then
  raise notice 'pg_cron жеткиликсиз: %', sqlerrm;
end $$;

-- 9) Ээси GPS номерин өзгөртө алат → админдерге билдирме
drop policy if exists "gps owner update" on public.listing_gps;
create policy "gps owner update" on public.listing_gps for update to authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id and l.user_id = auth.uid()))
  with check (exists (select 1 from public.listings l where l.id = listing_id and l.user_id = auth.uid()) and length(regexp_replace(gps_number, '\D', '', 'g')) >= 5);
create or replace function public.listing_gps_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.listing_id := old.listing_id; new.created_at := old.created_at; new.gps_ack := true;
  if new.gps_number is distinct from old.gps_number then
    perform public.notify_admins('Партнер GPS номерин өзгөрттү',
      coalesce((select title from public.listings where id = new.listing_id), '') || ' · ' || old.gps_number || ' → ' || new.gps_number, '/admin/listings');
  end if;
  return new;
end $$;
drop trigger if exists listing_gps_notify on public.listing_gps;
create trigger listing_gps_notify before update on public.listing_gps for each row execute function public.listing_gps_notify();
