-- Мастер бир күндө бир нече жолу «Жумушка чыктым» / «Жумуштан кеттим» баса алат
-- (мисалы түшкү тыныгуудан кийин кайра келсе). 047'ден кийин иштетиңиз. Кайра иштетсе зыяны жок.

-- 1) Күнүнө бир жазуу деген чектөө алынат
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.master_shifts'::regclass and contype = 'u' loop
    execute format('alter table public.master_shifts drop constraint %I', c);
  end loop;
end $$;
create index if not exists master_shifts_master_started on public.master_shifts (master_id, started_at desc);

-- 2) Жумушка чыгуу: бүгүн ачык смена болсо — ошол; болбосо жаңы смена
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
  n int;
  m public.masters;
begin
  if mid is null then raise exception 'master only'; end if;
  select started_at into t from public.master_shifts where master_id = mid and day = today and ended_at is null order by started_at desc limit 1;
  if t is not null then return t; end if;
  select count(*) into n from public.master_shifts where master_id = mid and day = today;
  select * into m from public.masters where id = mid;
  insert into public.master_shifts (master_id, day, branch) values (mid, today, coalesce(m.branch, '')) returning started_at into t;
  perform public.notify_admins('👨‍🔧 ' || m.name || case when n > 0 then ' кайра жумушка келди' else ' жумушка келди' end,
    to_char(t at time zone 'Asia/Bishkek', 'HH24:MI') || case when coalesce(m.branch, '') <> '' then ' · ' || m.branch else '' end,
    '/admin/master-work', 'shift-' || mid || '-' || today || case when n > 0 then '-' || n else '' end);
  return t;
end $$;
revoke all on function public.master_shift_start() from public, anon;
grant execute on function public.master_shift_start() to authenticated;

-- 3) Жумуштан кетүү: акыркы ачык смена жабылат (түн ортосунан өтсө да)
create or replace function public.master_shift_end()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  mid text := public.my_admin_master_id();
  t timestamptz;
begin
  if mid is null then raise exception 'master only'; end if;
  update public.master_shifts set ended_at = now()
   where id = (select id from public.master_shifts where master_id = mid and ended_at is null order by started_at desc limit 1)
  returning ended_at into t;
  if t is null then raise exception 'no shift'; end if;
  return t;
end $$;
revoke all on function public.master_shift_end() from public, anon;
grant execute on function public.master_shift_end() to authenticated;
