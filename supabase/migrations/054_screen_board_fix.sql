-- Точкадагы экран: бүгүн сменага келген мастер экранда көрүнсүн, ал админде «өчүк» (кардарларга жашырылган) болсо да.
-- 052'ден кийин иштетиңиз. Кайра иштетсе зыяны жок.

create or replace function public.screen_board(p_branch text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with today as (select (now() at time zone 'Asia/Bishkek')::date d),
  ms as (
    select m.* from public.masters m
     where (coalesce(trim(p_branch), '') = '' or m.branch = trim(p_branch))
       -- активдүү мастерлер + «өчүк» болсо да бүгүн сменага келгендер
       and (m.active or exists (select 1 from public.master_shifts s where s.master_id = m.id and s.day = (select d from today)))
  )
  select coalesce(jsonb_agg(x order by x->>'working' desc, x->>'firstIn'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', ms.id,
      'name', ms.name,
      'photoUrl', coalesce(ms.photo_url, ''),
      'specialty', coalesce(ms.specialty, ''),
      'branch', coalesce(ms.branch, ''),
      'working', exists (select 1 from public.master_shifts s where s.master_id = ms.id and s.day = (select d from today) and s.ended_at is null),
      'firstIn', (select min(s.started_at) from public.master_shifts s where s.master_id = ms.id and s.day = (select d from today)),
      'lastOut', (select max(s.ended_at) from public.master_shifts s where s.master_id = ms.id and s.day = (select d from today)),
      'minutes', coalesce((select sum(extract(epoch from (coalesce(s.ended_at, now()) - s.started_at)) / 60)::int
                             from public.master_shifts s where s.master_id = ms.id and s.day = (select d from today)), 0),
      'jobs', (select count(*) from public.master_jobs j where j.master_id = ms.id and j.day = (select d from today))
            + (select count(*) from public.bike_repairs r where r.master_id = ms.id
                 and (r.created_at at time zone 'Asia/Bishkek')::date = (select d from today))
    ) x
    from ms
  ) t;
$$;
revoke all on function public.screen_board(text) from public;
grant execute on function public.screen_board(text) to anon, authenticated;
