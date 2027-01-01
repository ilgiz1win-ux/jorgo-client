-- Электрондук кезек: кардар точкада номер алат (мисалы 310).
--   • Онлайн — колдонмодон; офлайн — точкадагы планшеттен же мастер/админ өзү кошот (телефону жок кардар).
--   • Ар бир номерде эмне иш экени жазылат (мисалы «тормоз иштебейт»).
--   • Кардардын телефону жазылат (экранга чыкпайт, мастер/админ гана көрөт).
--   • Мастер бир убакта 3 кардарга чейин иштейт: чакырылды → 🔧 жасалып жатат → ⏸ кардардын жообун күтүп жатат → бүттү.
--   • Кардар оңдотпой алып кетсе — «оңдотпой кетти» (left) жана себеби жазылат.
--   • 20:00дө кезек жабылат (уборка): күтүп жаткандар эртеңки кезекке ошол эле номери менен жылат,
--     андан кийин алынган номер эртеңки кезекке жазылат.
-- Номер ар бир точкада күн сайын 101'ден башталат. 048 жана 052'ден кийин иштетиңиз. Кайра иштетсе зыяны жок.

create table if not exists public.queue_tickets (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  day         date not null default ((now() at time zone 'Asia/Bishkek')::date),
  branch      text not null check (char_length(branch) between 1 and 80),
  number      integer not null,
  service     text not null default 'repair' check (service in ('repair', 'parts', 'rent', 'other')),
  name        text not null default '' check (char_length(name) <= 60),
  user_id     uuid,
  status      text not null default 'waiting',
  master_id   text references public.masters (id) on delete set null,
  master_name text not null default '',
  called_at   timestamptz,
  done_at     timestamptz,
  unique (branch, day, number)
);
-- Кошумча мамычалар (мурунку версия иштетилген болсо да)
alter table public.queue_tickets add column if not exists note text not null default '';
alter table public.queue_tickets add column if not exists source text not null default 'online';
alter table public.queue_tickets add column if not exists started_at timestamptz;
alter table public.queue_tickets add column if not exists phone text not null default '';
alter table public.queue_tickets add column if not exists moved_from date;
alter table public.queue_tickets add column if not exists left_reason text not null default '';
alter table public.queue_tickets drop constraint if exists queue_tickets_left_reason_check;
alter table public.queue_tickets add constraint queue_tickets_left_reason_check check (char_length(left_reason) <= 120);
alter table public.queue_tickets drop constraint if exists queue_tickets_phone_check;
alter table public.queue_tickets add constraint queue_tickets_phone_check check (char_length(phone) <= 20);
alter table public.queue_tickets drop constraint if exists queue_tickets_status_check;
alter table public.queue_tickets add constraint queue_tickets_status_check check (status in ('waiting', 'called', 'serving', 'hold', 'done', 'left', 'skipped', 'cancelled'));
alter table public.queue_tickets drop constraint if exists queue_tickets_note_check;
alter table public.queue_tickets add constraint queue_tickets_note_check check (char_length(note) <= 120);
alter table public.queue_tickets drop constraint if exists queue_tickets_source_check;
alter table public.queue_tickets add constraint queue_tickets_source_check check (source in ('online', 'offline'));

create index if not exists queue_tickets_branch_day on public.queue_tickets (branch, day, status, number);
create index if not exists queue_tickets_master_active on public.queue_tickets (master_id, status);
alter table public.queue_tickets enable row level security;
drop policy if exists "queue read own" on public.queue_tickets;
create policy "queue read own" on public.queue_tickets for select to authenticated
  using (user_id = auth.uid() or public.is_office_admin() or public.my_master_id() is not null);
revoke insert, update, delete on public.queue_tickets from anon, authenticated;

-- Мурунку версиялардын функциялары (аргументтери башка)
drop function if exists public.queue_take(text, text, text);
drop function if exists public.queue_take(text, text, text, text, text);
drop function if exists public.queue_add_offline(text, text, text, text);

-- Убакыт (тестте алмаштырылат) жана жабылуу сааты
create or replace function public.queue_now() returns timestamptz language sql stable as $$ select now() $$;
create or replace function public.queue_close_hour() returns int language sql immutable as $$ select 20 $$;
create or replace function public.queue_local_day() returns date language sql stable as $$
  select (public.queue_now() at time zone 'Asia/Bishkek')::date $$;
create or replace function public.queue_closed() returns boolean language sql stable as $$
  select extract(hour from public.queue_now() at time zone 'Asia/Bishkek') >= public.queue_close_hour() $$;
-- Жаңы номер кайсы күнгө жазылат: 20:00дөн кийин — эртеңкиге
create or replace function public.queue_day() returns date language sql stable as $$
  select public.queue_local_day() + case when public.queue_closed() then 1 else 0 end $$;

-- Телефон: сандар жана «+»; бош болушу мүмкүн, бирок толук эмес номер болбойт
create or replace function public.queue_phone(p text) returns text language plpgsql immutable as $$
declare x text := left(regexp_replace(coalesce(p, ''), '[^0-9+]', '', 'g'), 20);
begin
  if x <> '' and length(regexp_replace(x, '\D', '', 'g')) < 9 then raise exception 'bad_phone'; end if;
  return x;
end $$;

-- 20:00 уборка: мурунку күндөрдөгү күтүп жаткан номерлер кезектин күнүнө жылат (мүмкүн болсо ошол эле номер менен)
create or replace function public.queue_rollover(p_branch text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  d date := public.queue_day();
  t record;
  n int;
  moved int := 0;
begin
  if not exists (select 1 from public.queue_tickets where branch = p_branch and day < d and status = 'waiting') then return 0; end if;
  perform pg_advisory_xact_lock(hashtext('queue:' || p_branch || ':' || d));
  for t in select * from public.queue_tickets where branch = p_branch and day < d and status = 'waiting' order by day, number for update loop
    n := t.number;
    if exists (select 1 from public.queue_tickets where branch = p_branch and day = d and number = n) then
      select coalesce(max(number), 100) + 1 into n from public.queue_tickets where branch = p_branch and day = d;
    end if;
    update public.queue_tickets set day = d, number = n, moved_from = coalesce(moved_from, t.day) where id = t.id;
    if t.user_id is not null then
      perform public.notify_user(t.user_id, '🌙 Кезегиңиз эртеңкиге жылды: ' || n,
        'Точка ' || public.queue_close_hour() || ':00дө жабылды (уборка). ' || p_branch || ' · номериңиз ' || n, 'queue', 'queue-move-' || t.id || '-' || d);
    end if;
    moved := moved + 1;
  end loop;
  return moved;
end $$;
revoke all on function public.queue_rollover(text) from public, anon, authenticated;

-- Номер алуу. p_source: 'online' (колдонмо) же 'offline' (точкадагы планшет). Кайтарат: {id, number, ahead, day}
create or replace function public.queue_take(p_branch text, p_service text, p_name text, p_note text, p_source text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d date := public.queue_day();
  b text := trim(coalesce(p_branch, ''));
  uid uuid := auth.uid();
  ph text := public.queue_phone(p_phone);
  t public.queue_tickets;
  n int;
begin
  if b = '' then raise exception 'branch_required'; end if;
  if not exists (select 1 from public.masters where active and branch = b)
     and not exists (select 1 from public.settings s, jsonb_array_elements(case when jsonb_typeof(s.value) = 'array' then s.value else '[]'::jsonb end) e
                      where s.key = 'branches' and e->>'name' = b)
     and b not in ('Фучика көч., 62а', 'Манаса көч., 62а', 'Манас пр., 2а') then
    raise exception 'unknown_branch';
  end if;
  perform public.queue_rollover(b);
  -- Бир кардар бир точкада бир гана активдүү номер
  if uid is not null then
    select * into t from public.queue_tickets where user_id = uid and branch = b and status in ('waiting', 'called', 'serving', 'hold') order by created_at desc limit 1;
    if t.id is not null then
      return jsonb_build_object('id', t.id, 'number', t.number, 'existing', true, 'day', t.day,
        'ahead', (select count(*) from public.queue_tickets x where x.branch = b and x.day = t.day and x.status = 'waiting' and x.number < t.number));
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('queue:' || b || ':' || d));
  select coalesce(max(number), 100) + 1 into n from public.queue_tickets where branch = b and day = d;
  if n > 1999 then raise exception 'queue_full'; end if;
  insert into public.queue_tickets (branch, day, number, service, name, note, source, phone, user_id)
  values (b, d, n, coalesce(nullif(p_service, ''), 'repair'), left(trim(coalesce(p_name, '')), 60), left(trim(coalesce(p_note, '')), 120),
          case when p_source = 'offline' then 'offline' else 'online' end, ph, uid)
  returning * into t;
  return jsonb_build_object('id', t.id, 'number', t.number, 'existing', false, 'day', d,
    'ahead', (select count(*) from public.queue_tickets x where x.branch = b and x.day = d and x.status = 'waiting' and x.number < n));
end $$;
revoke all on function public.queue_take(text, text, text, text, text, text) from public;
grant execute on function public.queue_take(text, text, text, text, text, text) to anon, authenticated;

-- Мастер / админ: телефону жок же чалган кардарга офлайн номер берүү
create or replace function public.queue_add_offline(p_branch text, p_service text, p_name text, p_note text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  mid text := public.my_master_id();
  b text := trim(coalesce(p_branch, ''));
  d date := public.queue_day();
  ph text := public.queue_phone(p_phone);
  n int;
  id_ uuid;
begin
  if mid is null and not public.is_office_admin() then raise exception 'forbidden'; end if;
  if b = '' and mid is not null then select branch into b from public.masters where id = mid; end if;
  if coalesce(b, '') = '' then raise exception 'branch_required'; end if;
  perform public.queue_rollover(b);
  perform pg_advisory_xact_lock(hashtext('queue:' || b || ':' || d));
  select coalesce(max(number), 100) + 1 into n from public.queue_tickets where branch = b and day = d;
  insert into public.queue_tickets (branch, day, number, service, name, note, source, phone)
  values (b, d, n, coalesce(nullif(p_service, ''), 'repair'), left(trim(coalesce(p_name, '')), 60), left(trim(coalesce(p_note, '')), 120), 'offline', ph)
  returning id into id_;
  return jsonb_build_object('id', id_, 'number', n, 'day', d);
end $$;
revoke all on function public.queue_add_offline(text, text, text, text, text) from public, anon;
grant execute on function public.queue_add_offline(text, text, text, text, text) to authenticated;

-- Номердин абалы (ID белгилүү болсо). Телефон кайтарылбайт.
create or replace function public.queue_ticket(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare b text;
begin
  select branch into b from public.queue_tickets where id = p_id;
  if b is null then return null; end if;
  perform public.queue_rollover(b);
  return (select jsonb_build_object('id', t.id, 'number', t.number, 'branch', t.branch, 'status', t.status, 'service', t.service,
    'note', t.note, 'source', t.source, 'masterName', t.master_name, 'calledAt', t.called_at, 'day', t.day, 'movedFrom', t.moved_from,
    'today', public.queue_local_day(), 'closed', public.queue_closed(), 'closeHour', public.queue_close_hour(),
    'ahead', (select count(*) from public.queue_tickets x where x.branch = t.branch and x.day = t.day and x.status = 'waiting' and x.number < t.number))
  from public.queue_tickets t where t.id = p_id);
end $$;
revoke all on function public.queue_ticket(uuid) from public;
grant execute on function public.queue_ticket(uuid) to anon, authenticated;

-- Кардар өзү баш тартат
create or replace function public.queue_cancel(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.queue_tickets set status = 'cancelled', done_at = now()
   where id = p_id and status = 'waiting' and (user_id is null or user_id = auth.uid());
end $$;
revoke all on function public.queue_cancel(uuid) from public;
grant execute on function public.queue_cancel(uuid) to anon, authenticated;

-- Экран үчүн: иштеп жаткан номерлер жана кийинкилер (аттар, телефондор жок)
create or replace function public.queue_board(p_branch text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  b text := coalesce(trim(p_branch), '');
  x text;
  d date := public.queue_day();
begin
  for x in select distinct branch from public.queue_tickets where status = 'waiting' and day < d and (b = '' or branch = b) loop
    perform public.queue_rollover(x);
  end loop;
  return jsonb_build_object(
    'called', coalesce((select jsonb_agg(jsonb_build_object('number', number, 'masterName', master_name, 'calledAt', called_at,
                          'status', status, 'service', service, 'note', note, 'source', source) order by called_at desc)
                          from (select * from public.queue_tickets where status in ('called', 'serving', 'hold') and (b = '' or branch = b)
                                 order by called_at desc limit 9) c), '[]'::jsonb),
    'waiting', (select count(*) from public.queue_tickets where status = 'waiting' and day = d and (b = '' or branch = b)),
    'next', coalesce((select jsonb_agg(jsonb_build_object('number', number, 'service', service, 'note', note, 'source', source) order by number)
                        from (select * from public.queue_tickets where status = 'waiting' and day = d and (b = '' or branch = b)
                               order by number limit 12) w), '[]'::jsonb),
    'done', (select count(*) from public.queue_tickets where status = 'done' and day = public.queue_local_day() and (b = '' or branch = b)),
    'left', (select count(*) from public.queue_tickets where status = 'left' and day = public.queue_local_day() and (b = '' or branch = b)),
    'closed', public.queue_closed(),
    'closeHour', public.queue_close_hour()
  );
end $$;
revoke all on function public.queue_board(text) from public;
grant execute on function public.queue_board(text) to anon, authenticated;

-- Мастер: кийинки номерди чакыруу. Бир мастерде бир убакта 3 кардарга чейин.
create or replace function public.queue_call_next(p_branch text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  mid text := public.my_master_id();
  m public.masters;
  b text := trim(coalesce(p_branch, ''));
  d date := public.queue_day();
  t public.queue_tickets;
begin
  if mid is null and not public.is_office_admin() then raise exception 'forbidden'; end if;
  if public.queue_closed() then raise exception 'queue_closed'; end if;
  if mid is not null then select * into m from public.masters where id = mid; end if;
  if b = '' then b := coalesce(m.branch, ''); end if;
  if mid is not null and (select count(*) from public.queue_tickets where master_id = mid and status in ('called', 'serving', 'hold')) >= 3 then
    raise exception 'max_active';
  end if;
  perform public.queue_rollover(b);
  perform pg_advisory_xact_lock(hashtext('queue:' || b || ':' || d));
  select * into t from public.queue_tickets where branch = b and day = d and status = 'waiting' order by number limit 1 for update;
  if t.id is null then return null; end if;
  update public.queue_tickets set status = 'called', called_at = now(), master_id = mid, master_name = coalesce(m.name, 'Админ')
   where id = t.id returning * into t;
  if t.user_id is not null then
    perform public.notify_user(t.user_id, '🔔 Кезегиңиз келди: ' || t.number,
      'Мастер ' || t.master_name || ' сизди күтүп жатат · ' || t.branch, 'queue', 'queue-' || t.id);
  end if;
  return jsonb_build_object('id', t.id, 'number', t.number, 'status', t.status);
end $$;
revoke all on function public.queue_call_next(text) from public, anon;
grant execute on function public.queue_call_next(text) to authenticated;

-- Мастер: кайра чакыруу / иш башталды (serving) / кардардын жообун күтөм (hold) / бүттү / келген жок
create or replace function public.queue_set(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  mid text := public.my_master_id();
  t public.queue_tickets;
begin
  if mid is null and not public.is_office_admin() then raise exception 'forbidden'; end if;
  if p_status not in ('done', 'skipped', 'called', 'serving', 'hold') then raise exception 'bad_status'; end if;
  select * into t from public.queue_tickets where id = p_id for update;
  if t.id is null then raise exception 'not_found'; end if;
  if mid is not null and not public.is_office_admin() and t.master_id is distinct from mid then raise exception 'forbidden'; end if;
  update public.queue_tickets
     set status = p_status,
         done_at = case when p_status in ('done', 'skipped') then now() else null end,
         called_at = case when p_status = 'called' then now() else called_at end,
         started_at = case when p_status = 'serving' and started_at is null then now() else started_at end
   where id = p_id;
  if t.user_id is not null and p_status = 'hold' then
    perform public.notify_user(t.user_id, '⏸ Мастер сиздин жообуңузду күтүп жатат',
      'Номер ' || t.number || ' · ' || t.master_name || '. Колдонмодон же телефон аркылуу жооп бериңиз.', 'queue', 'queue-hold-' || t.id || '-' || extract(epoch from now())::bigint);
  end if;
  if t.user_id is not null and p_status = 'called' and t.status = 'called' then
    perform public.notify_user(t.user_id, '🔔 Кайра чакырылдыңыз: ' || t.number,
      'Мастер ' || t.master_name || ' сизди күтүп жатат · ' || t.branch, 'queue', 'queue-re-' || t.id || '-' || extract(epoch from now())::bigint);
  end if;
end $$;
revoke all on function public.queue_set(uuid, text) from public, anon;
grant execute on function public.queue_set(uuid, text) to authenticated;

-- Мастер: кардар оңдотпой алып кетти (себеби менен: кымбат, запчасть жок, ойлонот…)
create or replace function public.queue_left(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  mid text := public.my_master_id();
  t public.queue_tickets;
begin
  if mid is null and not public.is_office_admin() then raise exception 'forbidden'; end if;
  select * into t from public.queue_tickets where id = p_id for update;
  if t.id is null then raise exception 'not_found'; end if;
  if mid is not null and not public.is_office_admin() and t.master_id is distinct from mid then raise exception 'forbidden'; end if;
  if t.status not in ('called', 'serving', 'hold') then raise exception 'bad_status'; end if;
  update public.queue_tickets set status = 'left', left_reason = left(trim(coalesce(p_reason, '')), 120), done_at = now() where id = p_id;
end $$;
revoke all on function public.queue_left(uuid, text) from public, anon;
grant execute on function public.queue_left(uuid, text) to authenticated;
