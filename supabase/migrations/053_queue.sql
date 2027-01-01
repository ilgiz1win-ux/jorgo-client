-- Электрондук кезек: кардар точкада номер алат (мисалы 310). Мастер «Кийинкини чакыруу» басат,
-- точкадагы экранда «310 → Азамат» чыгат, колдонмо аркылуу алган кардарга билдирме барат.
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
  status      text not null default 'waiting' check (status in ('waiting', 'called', 'done', 'skipped', 'cancelled')),
  master_id   text references public.masters (id) on delete set null,
  master_name text not null default '',
  called_at   timestamptz,
  done_at     timestamptz,
  unique (branch, day, number)
);
create index if not exists queue_tickets_branch_day on public.queue_tickets (branch, day, status, number);
alter table public.queue_tickets enable row level security;
drop policy if exists "queue read own" on public.queue_tickets;
create policy "queue read own" on public.queue_tickets for select to authenticated
  using (user_id = auth.uid() or public.is_office_admin() or public.my_master_id() is not null);
revoke insert, update, delete on public.queue_tickets from anon, authenticated;

-- Номер алуу (кирген кардар же точкадагы планшет). Кайтарат: {id, number, ahead}
create or replace function public.queue_take(p_branch text, p_service text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Asia/Bishkek')::date;
  b text := trim(coalesce(p_branch, ''));
  uid uuid := auth.uid();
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
  -- Бир кардар бир точкада бир убакта бир гана номер
  if uid is not null then
    select * into t from public.queue_tickets where user_id = uid and branch = b and day = today and status in ('waiting', 'called') limit 1;
    if t.id is not null then
      return jsonb_build_object('id', t.id, 'number', t.number, 'existing', true,
        'ahead', (select count(*) from public.queue_tickets x where x.branch = b and x.day = today and x.status = 'waiting' and x.number < t.number));
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('queue:' || b || ':' || today));
  select coalesce(max(number), 100) + 1 into n from public.queue_tickets where branch = b and day = today;
  if n > 1099 then raise exception 'queue_full'; end if;
  insert into public.queue_tickets (branch, day, number, service, name, user_id)
  values (b, today, n, coalesce(nullif(p_service, ''), 'repair'), left(trim(coalesce(p_name, '')), 60), uid)
  returning * into t;
  return jsonb_build_object('id', t.id, 'number', t.number, 'existing', false,
    'ahead', (select count(*) from public.queue_tickets x where x.branch = b and x.day = today and x.status = 'waiting' and x.number < n));
end $$;
revoke all on function public.queue_take(text, text, text) from public;
grant execute on function public.queue_take(text, text, text) to anon, authenticated;

-- Номердин абалы (ID белгилүү болсо — колдонмо жана планшет үчүн)
create or replace function public.queue_ticket(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('id', t.id, 'number', t.number, 'branch', t.branch, 'status', t.status, 'service', t.service,
    'masterName', t.master_name, 'calledAt', t.called_at, 'day', t.day,
    'ahead', (select count(*) from public.queue_tickets x where x.branch = t.branch and x.day = t.day and x.status = 'waiting' and x.number < t.number))
  from public.queue_tickets t where t.id = p_id;
$$;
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

-- Экран үчүн: азыр кимдер кабыл алууда жана кийинки номерлер (аттар, телефондор жок)
create or replace function public.queue_board(p_branch text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with q as (
    select * from public.queue_tickets
     where day = (now() at time zone 'Asia/Bishkek')::date
       and (coalesce(trim(p_branch), '') = '' or branch = trim(p_branch))
  )
  select jsonb_build_object(
    'called', coalesce((select jsonb_agg(jsonb_build_object('number', number, 'masterName', master_name, 'calledAt', called_at) order by called_at desc)
                          from (select * from q where status = 'called' order by called_at desc limit 6) c), '[]'::jsonb),
    'waiting', (select count(*) from q where status = 'waiting'),
    'next', coalesce((select jsonb_agg(number order by number) from (select number from q where status = 'waiting' order by number limit 8) w), '[]'::jsonb)
  );
$$;
revoke all on function public.queue_board(text) from public;
grant execute on function public.queue_board(text) to anon, authenticated;

-- Мастер: кийинки номерди чакыруу. Мурунку чакырганы «бүттү» болот.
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
  today date := (now() at time zone 'Asia/Bishkek')::date;
  t public.queue_tickets;
begin
  if mid is null and not public.is_office_admin() then raise exception 'forbidden'; end if;
  if mid is not null then select * into m from public.masters where id = mid; end if;
  if b = '' then b := coalesce(m.branch, ''); end if;
  -- мурункусу бүттү
  update public.queue_tickets set status = 'done', done_at = now()
   where branch = b and day = today and status = 'called'
     and ((mid is not null and master_id = mid) or (mid is null and master_id is null));
  perform pg_advisory_xact_lock(hashtext('queue:' || b || ':' || today));
  select * into t from public.queue_tickets where branch = b and day = today and status = 'waiting' order by number limit 1 for update;
  if t.id is null then return null; end if;
  update public.queue_tickets set status = 'called', called_at = now(), master_id = mid,
         master_name = coalesce(m.name, 'Админ')
   where id = t.id returning * into t;
  if t.user_id is not null then
    perform public.notify_user(t.user_id, '🔔 Кезегиңиз келди: ' || t.number,
      'Мастер ' || t.master_name || ' сизди күтүп жатат · ' || t.branch, 'queue', 'queue-' || t.id);
  end if;
  return jsonb_build_object('id', t.id, 'number', t.number, 'service', t.service, 'name', t.name,
    'waiting', (select count(*) from public.queue_tickets x where x.branch = b and x.day = today and x.status = 'waiting'));
end $$;
revoke all on function public.queue_call_next(text) from public, anon;
grant execute on function public.queue_call_next(text) to authenticated;

-- Мастер: «Бүттү» / «Келген жок» / кайра чакыруу
create or replace function public.queue_set(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare mid text := public.my_master_id();
begin
  if mid is null and not public.is_office_admin() then raise exception 'forbidden'; end if;
  if p_status not in ('done', 'skipped', 'called') then raise exception 'bad_status'; end if;
  update public.queue_tickets
     set status = p_status,
         done_at = case when p_status = 'called' then null else now() end,
         called_at = case when p_status = 'called' then now() else called_at end
   where id = p_id;
end $$;
revoke all on function public.queue_set(uuid, text) from public, anon;
grant execute on function public.queue_set(uuid, text) to authenticated;
