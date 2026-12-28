-- Ижара кардарына билдирмелер (телефонго push + колдонмодогу «Билдирмелер»):
--   • ижара башталганда — «Jorgoarenda'га кош келиңиз! Биз менен болгонуңузга кубанычтабыз…»
--   • ар күнү эртең менен (09:00) — «Бүгүнкү ижара акысына 600 сом алынды · балансыңызда 2 400 сом калды (4 күнгө жетет)»
-- Jorgo'нун велосипеддери жана өнөктөштөрдүн велосипеддери үчүн. Эскертүүлөр (баланс аз) мурункудай калат.
-- 044 иштетилгенден кийин иштетиңиз. Кайра иштетсе зыяны жок.

-- 1) Ижара башталды → кош келиңиз (029'дагы функция, билдирменин тексти гана өзгөрдү)
create or replace function public.admin_rent_start(p_id uuid, p_details jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rental_requests;
  no integer;
  d jsonb := coalesce(p_details, '{}'::jsonb);
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  select * into r from public.rental_requests where id = p_id for update;
  if r.id is null or r.status <> 'new' then return r.contract_no; end if;
  no := coalesce(r.contract_no, nextval('public.rent_contract_seq'));
  update public.rental_requests set
    status = 'active', started_at = now(), charged_days = 0, contract_no = no,
    bike_no = left(coalesce(d->>'bikeNo', ''), 40),
    jorgo_no = left(coalesce(d->>'jorgoNo', ''), 40),
    battery_no = left(coalesce(d->>'batteryNo', ''), 60),
    bike_value = nullif(d->>'bikeValue', '')::int,
    deposit = nullif(d->>'deposit', '')::int,
    collateral = left(coalesce(d->>'collateral', ''), 120),
    kit = case when jsonb_typeof(d->'kit') = 'array' then d->'kit' else '[]'::jsonb end,
    handover_defects = case when d->>'defects' in ('none', 'scratches') then d->>'defects' else '' end,
    handover_note = left(coalesce(d->>'handoverNote', ''), 300),
    handover_ok = coalesce((d->>'handoverOk')::boolean, true),
    staff_name = left(coalesce(d->>'staff', ''), 80)
  where id = p_id;
  if r.billing then
    perform public.notify_user(r.user_id, 'Jorgoarenda''га кош келиңиз! 🚲',
      'Биз менен болгонуңузга кубанычтабыз! ' || r.bike_name || ' · Келишим №' || no ||
      '. Бүгүн акысыз, эртеңден баштап күнүнө ' || r.daily_price || ' сом балансыңыздан алынат (минимум ' || public.rent_min_days() || ' күн). Балансыңыз: ' ||
      public.wallet_balance_of(r.user_id) || ' сом. Жакшы жол! 🙌', 'rent', 'rent-welcome-' || r.id);
  end if;
  return no;
end $$;
revoke all on function public.admin_rent_start(uuid, jsonb) from public, anon;
grant execute on function public.admin_rent_start(uuid, jsonb) to authenticated;

-- 2) Күн сайын эртең менен (09:00) кардарга: бүгүнкү ижара акысына канча алынды, балансында канча калды.
--    Акы түн ортосунда алынат, бирок билдирме кардарды түнкүсүн ойготпошу үчүн эртең менен барат.
create or replace function public.rent_remind_all()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  n integer := 0;
  bal integer;
  left_days integer;
  local_now timestamp := now() at time zone 'Asia/Bishkek';
  today text := to_char(local_now, 'YYYY-MM-DD');
  slot text := to_char(local_now, 'HH24');
  morning boolean := extract(hour from local_now) < 12;
  day0 timestamptz := date_trunc('day', local_now) at time zone 'Asia/Bishkek';
  paid integer;
begin
  for r in select * from public.rental_requests where billing and status = 'active' and user_id is not null and daily_price > 0 loop
    perform public.rent_bill_one(r.id);  -- акы алынбай калса, адегенде алат (кайра чакырса зыяны жок)
    bal := public.wallet_balance_of(r.user_id);
    left_days := floor(bal::numeric / r.daily_price)::int;

    -- Эртең менен: бүгүн канча алынды, канча калды (эскертүү ушуга кошулат — эки билдирме барбайт)
    if morning then
      select coalesce(-sum(amount), 0) into paid from public.wallet_tx where rental_id = r.id and kind = 'rent' and created_at >= day0;
      if paid > 0 then
        perform public.notify_user(r.user_id, case when bal < 0 then '⚠️ Ижара акысы алынды — карыз бар' else 'Ижара акысы алынды 🚲' end,
          'Бүгүнкү ижара акысына ' || paid || ' сом алынды · ' || r.bike_name || '. ' ||
          case when bal < 0 then 'Карызыңыз: ' || abs(bal) || ' сом — балансты бүгүн толуктаңыз.'
               else 'Балансыңызда ' || bal || ' сом калды (' || left_days || ' күнгө жетет).' ||
                 case when left_days <= 1 then ' Балансты толуктап коюңуз.' else '' end end,
          'payment', 'rent-paid-' || r.id || '-' || today);
        n := n + 1;
        continue;
      end if;
    end if;

    if bal < 0 then
      perform public.notify_user(r.user_id, '⚠️ Ижара мөөнөтү өтүп кетти',
        r.bike_name || ' · карызыңыз ' || abs(bal) || ' сом. Балансты бүгүн толуктаңыз же велосипедди кайтарып бериңиз (келишим 6-бөлүм).',
        'reminder', 'rent-due-' || r.id || '-' || today || '-' || slot);
      n := n + 1;
    elsif left_days <= 1 then
      perform public.notify_user(r.user_id, 'Аренда келди — балансты толуктаңыз',
        r.bike_name || ' · балансыңызда ' || bal || ' сом калды, ' ||
        case when left_days = 1 then 'бир гана күнгө жетет' else 'эртеңкиге жетпейт' end ||
        ' (күнүнө ' || r.daily_price || ' сом).',
        'reminder', 'rent-low-' || r.id || '-' || today || '-' || slot);
      n := n + 1;
    elsif left_days = 2 and morning then
      perform public.notify_user(r.user_id, 'Ижарага 2 күн калды',
        r.bike_name || ' · балансыңыз ' || bal || ' сом, 2 күнгө жетет. Алдын ала толуктап коюңуз.',
        'reminder', 'rent-soon-' || r.id || '-' || today);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.rent_remind_all() from public, anon, authenticated;

-- 3) Өнөктөштүн велосипеди: эртең мененки 09:10 билдирмеси (акы 09:05те кайра текшерилет)
create or replace function public.partner_paid_notices()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  b record;
  n integer := 0;
  local_now timestamp := now() at time zone 'Asia/Bishkek';
  day0 timestamptz := date_trunc('day', local_now) at time zone 'Asia/Bishkek';
  paid integer;
  bal integer;
begin
  for b in select x.id, x.user_id, x.daily_price, coalesce(l.title, 'Ижара') title from public.listing_bookings x left join public.listings l on l.id = x.listing_id
           where x.status = 'taken' and x.started_at is not null and coalesce(x.daily_price, 0) > 0 loop
    select coalesce(-sum(amount), 0) into paid from public.wallet_tx where booking_id = b.id and kind = 'rent' and created_at >= day0;
    continue when paid <= 0;
    bal := public.wallet_balance_of(b.user_id);
    perform public.notify_user(b.user_id, case when bal < 0 then '⚠️ Ижара акысы алынды — карыз бар' else 'Ижара акысы алынды 🚲' end,
      'Бүгүнкү ижара акысына ' || paid || ' сом алынды · ' || b.title || '. ' ||
      case when bal < 0 then 'Карызыңыз: ' || abs(bal) || ' сом — балансты бүгүн толуктаңыз.'
           else 'Балансыңызда ' || bal || ' сом калды (' || floor(bal::numeric / b.daily_price)::int || ' күнгө жетет).' end,
      'payment', 'prent-paid-' || b.id || '-' || to_char(local_now, 'YYYY-MM-DD'));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.partner_paid_notices() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('jorgo-partner-paid-notices', '10 3 * * *', 'select public.partner_paid_notices()');  -- Бишкек 09:10
exception when others then
  raise notice 'pg_cron жеткиликсиз: %', sqlerrm;
end $$;

-- 4) Өнөктөштүн велосипеди: ижара башталды → кош келиңиз (041'деги функция, тексти гана өзгөрдү)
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
      perform public.notify_user(b.user_id, 'Jorgoarenda''га кош келиңиз! 🔑',
        'Биз менен болгонуңузга кубанычтабыз! ' || coalesce(t, '') || ' · бүгүн акысыз, эртеңден баштап күнүнө ' || price ||
        ' сом Jorgo балансыңыздан алынат. Балансыңыз: ' || public.wallet_balance_of(b.user_id) || ' сом. Жакшы жол! 🙌', 'rent', 'prent-welcome-' || b.id);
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
