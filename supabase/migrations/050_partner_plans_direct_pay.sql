-- 050: Партнерлордун ижарасы
--  A) Велосипед лимити: ар бир партнер 10 велосипедге чейин акысыз кошот. Андан ашыгы — ар бир кошумча велосипедге
--     айлык же жылдык акы (Jorgo балансынан төлөнөт, дароо иштейт). Сандарды админ өзгөртөт: settings.partnerPlan.
--     Мөөнөтү бүтсө: жаңы велосипед кошулбайт, ашыкча «Бош» велосипеддер жашырылат (ижарадагыларга тийбейт).
--  B) Төлөм жолу: ар бир партнер өзү тандайт —
--     'jorgo'  — мурдагыдай: кардардын Jorgo балансынан күн сайын алынат, Jorgo үлүшүн кармап партнерге которот;
--     'direct' — кардар партнерге түз (банк / QR) төлөйт жана скриншотун колдонмодо партнерге жөнөтөт,
--                партнер «Алдым ✅» же «Келген жок» дейт. Jorgo балансы жана үлүш колдонулбайт.
-- 045 иштетилгенден кийин иштетиңиз. Кайра иштетсе зыяны жок.

-- ─────────────────────────────────────────────────────────────
-- A) Велосипед лимити жана кошумча орундар
insert into public.settings (key, value) values ('partnerPlan', '{"freeBikes": 10, "monthPrice": 200, "yearPrice": 2000}'::jsonb)
on conflict (key) do nothing;

create or replace function public.partner_plan_cfg()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'freeBikes',  greatest(0, coalesce((v->>'freeBikes')::int, 10)),
    'monthPrice', greatest(0, coalesce((v->>'monthPrice')::int, 200)),
    'yearPrice',  greatest(0, coalesce((v->>'yearPrice')::int, 2000)))
  from (select coalesce((select value from public.settings where key = 'partnerPlan'), '{}'::jsonb) v) s;
$$;
grant execute on function public.partner_plan_cfg() to anon, authenticated;

create table if not exists public.partner_plans (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  slots      integer not null check (slots between 1 and 500),
  period     text not null check (period in ('month', 'year')),
  amount     integer not null check (amount >= 0),
  starts_at  timestamptz not null default now(),
  ends_at    timestamptz not null,
  note       text not null default ''
);
create index if not exists partner_plans_owner on public.partner_plans (owner_id, ends_at desc);
alter table public.partner_plans enable row level security;
drop policy if exists "plans read" on public.partner_plans;
create policy "plans read" on public.partner_plans for select to authenticated using (owner_id = auth.uid() or public.is_admin());

-- Азыр иштеп турган кошумча орундар
create or replace function public.partner_paid_slots(p_owner uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(slots), 0)::int from public.partner_plans where owner_id = p_owner and now() >= starts_at and now() < ends_at;
$$;
revoke all on function public.partner_paid_slots(uuid) from public, anon, authenticated;

create or replace function public.partner_bike_limit(p_owner uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select (public.partner_plan_cfg()->>'freeBikes')::int + public.partner_paid_slots(p_owner);
$$;
revoke all on function public.partner_bike_limit(uuid) from public, anon, authenticated;

-- Лимитке кирген велосипеддер: текшерүүдө, бош, ижарада (sold) жана жашырылган
create or replace function public.partner_bike_count(p_owner uuid, p_except uuid default null)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int from public.listings
   where user_id = p_owner and kind = 'rent' and status in ('pending', 'active', 'sold', 'hidden') and id is distinct from p_except;
$$;
revoke all on function public.partner_bike_count(uuid, uuid) from public, anon, authenticated;

-- Партнердун өзү: лимит, колдонулганы, тарифтер, сатып алгандары
create or replace function public.partner_plan_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login_required'; end if;
  return public.partner_plan_cfg() || jsonb_build_object(
    'paidSlots', public.partner_paid_slots(uid),
    'limit',     public.partner_bike_limit(uid),
    'used',      public.partner_bike_count(uid),
    'active',    (select count(*) from public.listings where user_id = uid and kind = 'rent' and status in ('pending', 'active', 'sold')),
    'plans',     coalesce((select jsonb_agg(jsonb_build_object('id', id, 'slots', slots, 'period', period, 'amount', amount, 'startsAt', starts_at, 'endsAt', ends_at) order by created_at desc)
                           from public.partner_plans where owner_id = uid), '[]'::jsonb));
end $$;
revoke all on function public.partner_plan_status() from public, anon;
grant execute on function public.partner_plan_status() to authenticated;

-- Кошумча орун сатып алуу (Jorgo балансынан). Ката: low_balance
create or replace function public.partner_plan_buy(p_slots integer, p_period text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  cfg jsonb := public.partner_plan_cfg();
  per text := case when p_period = 'year' then 'year' else 'month' end;
  amt integer;
  pid uuid;
  who text;
begin
  if uid is null then raise exception 'login_required'; end if;
  if p_slots is null or p_slots < 1 or p_slots > 500 then raise exception 'bad_slots'; end if;
  amt := p_slots * (cfg->>(case when per = 'year' then 'yearPrice' else 'monthPrice' end))::int;
  if amt > 0 and public.wallet_balance_of(uid) < amt then raise exception 'low_balance'; end if;
  insert into public.partner_plans (owner_id, slots, period, amount, ends_at)
  values (uid, p_slots, per, amt, now() + case when per = 'year' then interval '1 year' else interval '1 month' end)
  returning id into pid;
  if amt > 0 then
    insert into public.wallet_tx (user_id, amount, kind, note)
    values (uid, -amt, 'listing', 'Кошумча велосипед орду: ' || p_slots || ' шт · ' || case when per = 'year' then '1 жыл' else '1 ай' end);
  end if;
  select coalesce(nullif(full_name, ''), phone, 'Партнер') into who from public.profiles where id = uid;
  perform public.notify_admins('💼 Партнер кошумча орун алды', coalesce(who, 'Партнер') || ' · ' || p_slots || ' велосипед · '
    || case when per = 'year' then '1 жыл' else '1 ай' end || ' · ' || amt || ' сом', '/admin/partners');
  perform public.notify_user(uid, 'Кошумча орундар ачылды ✅', p_slots || ' велосипед кошо аласыз · '
    || to_char((now() + case when per = 'year' then interval '1 year' else interval '1 month' end) at time zone 'Asia/Bishkek', 'DD.MM.YYYY') || ' чейин', 'info');
  return pid;
end $$;
revoke all on function public.partner_plan_buy(integer, text) from public, anon;
grant execute on function public.partner_plan_buy(integer, text) to authenticated;

-- Жарыя берүү: ижара велосипеди лимиттен ашпасын; сатуу жарыялары мурдагыдай 5ке чейин (сатуу гана саналат)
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
  if kind = 'rent' then
    if public.partner_bike_count(uid) >= public.partner_bike_limit(uid) then raise exception 'bike_limit'; end if;
  elsif (select count(*) from public.listings x where x.user_id = uid and x.kind = 'sale' and x.status in ('pending', 'active')) >= 5 then
    raise exception 'too_many';
  end if;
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

-- Жашырылган велосипедди кайра «Бош» кылса — лимит текшерилет (админге тийбейт)
create or replace function public.listings_bike_limit_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kind = 'rent' and new.status = 'active' and old.status = 'hidden' and not public.is_admin()
     and (select count(*) from public.listings where user_id = new.user_id and kind = 'rent' and status in ('pending', 'active', 'sold') and id <> new.id)
         >= public.partner_bike_limit(new.user_id) then
    raise exception 'bike_limit';
  end if;
  return new;
end $$;
drop trigger if exists listings_bike_limit_guard on public.listings;
create trigger listings_bike_limit_guard before update on public.listings
  for each row execute function public.listings_bike_limit_guard();

-- Күн сайын: мөөнөтү бүтөөрүнө 3 күн калганда эскертүү; бүткөндө ашыкча «Бош» велосипеддер жашырылат (эң жаңылары)
create or replace function public.partner_plans_daily()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  extra integer;
  n integer := 0;
  today text := to_char(now() at time zone 'Asia/Bishkek', 'YYYY-MM-DD');
begin
  for r in select owner_id, max(ends_at) e from public.partner_plans where ends_at > now() and ends_at < now() + interval '3 days' group by owner_id loop
    perform public.notify_user(r.owner_id, 'Кошумча орундардын мөөнөтү бүтүп жатат ⏳',
      to_char(r.e at time zone 'Asia/Bishkek', 'DD.MM.YYYY') || ' чейин. Узартпасаңыз, ашыкча велосипеддер жашырылат.', 'reminder',
      'plan-soon-' || r.owner_id || '-' || to_char(r.e, 'YYYY-MM-DD'));
  end loop;
  for r in select user_id, count(*) c from public.listings where kind = 'rent' and status in ('pending', 'active', 'sold') group by user_id loop
    extra := r.c - public.partner_bike_limit(r.user_id);
    continue when extra <= 0;
    with x as (
      select id from public.listings where user_id = r.user_id and kind = 'rent' and status in ('active', 'pending')
       order by created_at desc limit extra)
    update public.listings l set status = 'hidden' from x where l.id = x.id;
    perform public.notify_user(r.user_id, 'Кошумча орундардын мөөнөтү бүттү',
      'Акысыз ' || (public.partner_plan_cfg()->>'freeBikes') || ' велосипеддөн ашыгы жашырылды. Кайра ачуу үчүн «Менин эсебим» бөлүмүнөн орун алыңыз.',
      'reminder', 'plan-ended-' || r.user_id || '-' || today);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.partner_plans_daily() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('jorgo-partner-plans', '20 3 * * *', 'select public.partner_plans_daily()');  -- Бишкек 09:20
exception when others then
  raise notice 'pg_cron жок — partner_plans_daily() колго чакырылат';
end $$;

-- ─────────────────────────────────────────────────────────────
-- B) Төлөм жолу: Jorgo аркылуу же партнерге түз
alter table public.partner_bank add column if not exists pay_mode text not null default 'jorgo';
alter table public.partner_bank drop constraint if exists partner_bank_pay_mode_check;
alter table public.partner_bank add constraint partner_bank_pay_mode_check check (pay_mode in ('jorgo', 'direct') and (pay_mode = 'jorgo' or bank <> 'cash'));
alter table public.partner_bank add column if not exists qr_url text not null default '';
alter table public.partner_bank drop constraint if exists partner_bank_qr_check;
alter table public.partner_bank add constraint partner_bank_qr_check check (qr_url = '' or qr_url like 'https://%' or qr_url like 'data:%');

create or replace function public.partner_pay_mode(p_owner uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select pay_mode from public.partner_bank where owner_id = p_owner), 'jorgo');
$$;
grant execute on function public.partner_pay_mode(uuid) to anon, authenticated;

alter table public.listing_bookings add column if not exists pay_mode text not null default 'jorgo';
alter table public.listing_bookings drop constraint if exists listing_bookings_pay_mode_check;
alter table public.listing_bookings add constraint listing_bookings_pay_mode_check check (pay_mode in ('jorgo', 'direct'));

-- Брондоо: түз төлөмдө баланс керек эмес
create or replace function public.listing_bookings_balance_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare price integer := public.listing_daily_price(new.listing_id);
begin
  new.pay_mode := public.partner_pay_mode(new.owner_id);
  if new.pay_mode = 'jorgo' and price is not null and price > 0 and public.wallet_balance_of(new.user_id) < price * public.rent_min_days() then
    raise exception 'rent_low_balance';
  end if;
  new.daily_price := price;
  return new;
end $$;

-- Күнүмдүк акы: түз төлөмдө Jorgo балансынан алынбайт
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
  if b.status not in ('taken', 'returned') or b.pay_mode = 'direct' then return; end if;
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

-- «Берилди»: түз төлөмдө баланс текшерилбейт, кош келиңиз тексти башка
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
      if b.pay_mode = 'jorgo' and price > 0 and public.wallet_balance_of(b.user_id) < price then raise exception 'customer_low_balance'; end if;
      update public.listing_bookings set status = 'taken', daily_price = price, started_at = now(), charged_days = 0,
        note = left(coalesce(p_note, ''), 300), updated_at = now() where id = b.id;
      update public.listings set status = 'sold' where id = b.listing_id and status = 'active';
      if b.pay_mode = 'direct' then
        perform public.notify_user(b.user_id, 'Jorgoarenda''га кош келиңиз! 🔑',
          'Биз менен болгонуңузга кубанычтабыз! ' || coalesce(t, '') || ' · ижара акысын (күнүнө ' || price ||
          ' сом) велосипеддин ээсине түз төлөйсүз. Төлөгөндөн кийин скриншотун колдонмодо «Төлөдүм» аркылуу жөнөтүңүз. Жакшы жол! 🙌', 'rent', 'prent-welcome-' || b.id);
      else
        perform public.notify_user(b.user_id, 'Jorgoarenda''га кош келиңиз! 🔑',
          'Биз менен болгонуңузга кубанычтабыз! ' || coalesce(t, '') || ' · бүгүн акысыз, эртеңден баштап күнүнө ' || price ||
          ' сом Jorgo балансыңыздан алынат. Балансыңыз: ' || public.wallet_balance_of(b.user_id) || ' сом. Жакшы жол! 🙌', 'rent', 'prent-welcome-' || b.id);
      end if;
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

-- Ижарачы: кимге, кайсы банкка төлөйт (брондогон кардарга гана; ээсине жана админге да)
create or replace function public.booking_pay_info(p_booking uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  b public.listing_bookings;
  pb public.partner_bank;
begin
  select * into b from public.listing_bookings where id = p_booking;
  if b.id is null or not (uid = b.user_id or uid = b.owner_id or public.is_admin()) then raise exception 'forbidden'; end if;
  if b.pay_mode <> 'direct' then return jsonb_build_object('mode', 'jorgo', 'dailyPrice', b.daily_price); end if;
  if uid = b.user_id and b.status not in ('requested', 'taken', 'returned') then raise exception 'forbidden'; end if;
  select * into pb from public.partner_bank where owner_id = b.owner_id;
  return jsonb_build_object('mode', 'direct', 'dailyPrice', b.daily_price,
    'bank', coalesce(public.partner_bank_label(pb.bank, pb.bank_name), ''), 'account', coalesce(pb.account, ''),
    'holder', coalesce(pb.holder, ''), 'qrUrl', coalesce(pb.qr_url, ''),
    'sent', (select coalesce(sum(amount), 0) from public.listing_payments where booking_id = b.id and status <> 'rejected'),
    'confirmed', (select coalesce(sum(amount), 0) from public.listing_payments where booking_id = b.id and status = 'confirmed'));
end $$;

-- Ижарачынын партнерге түз төлөмдөрү (скриншот менен)
create table if not exists public.listing_payments (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  booking_id  uuid not null references public.listing_bookings (id) on delete cascade,
  listing_id  uuid not null references public.listings (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  owner_id    uuid not null references auth.users (id) on delete cascade,
  amount      integer not null check (amount between 1 and 1000000),
  screenshot  text not null check (char_length(screenshot) between 5 and 300),
  note        text not null default '' check (char_length(note) <= 300),
  status      text not null default 'sent' check (status in ('sent', 'confirmed', 'rejected')),
  decided_at  timestamptz,
  owner_note  text not null default '' check (char_length(owner_note) <= 300)
);
create index if not exists listing_payments_booking on public.listing_payments (booking_id, created_at desc);
create index if not exists listing_payments_owner on public.listing_payments (owner_id, created_at desc);
alter table public.listing_payments enable row level security;
drop policy if exists "lpay read" on public.listing_payments;
create policy "lpay read" on public.listing_payments for select to authenticated using (user_id = auth.uid() or owner_id = auth.uid() or public.is_admin());

-- Партнер ижарачы жөнөткөн скриншотту көрө алат (кардардын жабык папкасында турат)
drop policy if exists "documents payment read" on storage.objects;
create policy "documents payment read" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and exists (select 1 from public.listing_payments p where p.screenshot = name and p.owner_id = auth.uid()));

-- Ижарачы: «Төлөдүм» — сумма жана скриншот. Партнерге билдирме барат.
create or replace function public.booking_pay_send(p_booking uuid, p_amount integer, p_screenshot text, p_note text default '')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  b public.listing_bookings;
  t text;
  pid uuid;
begin
  select * into b from public.listing_bookings where id = p_booking;
  if b.id is null or b.user_id is distinct from uid then raise exception 'forbidden'; end if;
  if b.pay_mode <> 'direct' then raise exception 'not_direct'; end if;
  if b.status not in ('requested', 'taken', 'returned') then raise exception 'bad_status'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 1000000 then raise exception 'bad_amount'; end if;
  if coalesce(p_screenshot, '') not like uid::text || '/%' then raise exception 'bad_screenshot'; end if;
  if (select count(*) from public.listing_payments where user_id = uid and created_at > now() - interval '1 day') >= 20 then raise exception 'too_many'; end if;
  insert into public.listing_payments (booking_id, listing_id, user_id, owner_id, amount, screenshot, note)
  values (b.id, b.listing_id, uid, b.owner_id, p_amount, p_screenshot, left(trim(coalesce(p_note, '')), 300))
  returning id into pid;
  select title into t from public.listings where id = b.listing_id;
  perform public.notify_user(b.owner_id, '💸 Ижарачы төлөдү: ' || p_amount || ' сом',
    coalesce(nullif(b.customer_name, ''), 'Кардар') || ' · ' || left(coalesce(t, ''), 60) || '. Скриншотту текшерип, «Алдым» же «Келген жок» деп белгилеңиз.', 'payment');
  return pid;
end $$;
revoke all on function public.booking_pay_send(uuid, integer, text, text) from public, anon;
grant execute on function public.booking_pay_send(uuid, integer, text, text) to authenticated;

-- Партнер (же админ): «Алдым ✅» / «Келген жок»
create or replace function public.booking_pay_decide(p_id uuid, p_ok boolean, p_note text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  p public.listing_payments;
  t text;
begin
  select * into p from public.listing_payments where id = p_id;
  if p.id is null or not (uid = p.owner_id or public.is_admin()) then raise exception 'forbidden'; end if;
  if p.status <> 'sent' then raise exception 'bad_status'; end if;
  update public.listing_payments set status = case when p_ok then 'confirmed' else 'rejected' end, decided_at = now(),
    owner_note = left(trim(coalesce(p_note, '')), 300) where id = p.id;
  select title into t from public.listings where id = p.listing_id;
  perform public.notify_user(p.user_id,
    case when p_ok then 'Төлөмүңүз кабыл алынды ✅' else '⚠️ Төлөмүңүз табылган жок' end,
    p.amount || ' сом · ' || left(coalesce(t, ''), 60) ||
    case when p_ok then '. Рахмат!' else '. Велосипеддин ээси менен байланышыңыз' || case when coalesce(trim(p_note), '') <> '' then ': ' || left(trim(p_note), 120) else '.' end end,
    'payment');
end $$;
revoke all on function public.booking_pay_decide(uuid, boolean, text) from public, anon;
grant execute on function public.booking_pay_decide(uuid, boolean, text) to authenticated;

revoke all on function public.booking_pay_info(uuid) from public, anon;
grant execute on function public.booking_pay_info(uuid) to authenticated;
