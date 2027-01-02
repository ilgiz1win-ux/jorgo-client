-- Точкадагы экран (телевизор): ким жумушта, бүгүн канча саат иштеди, канча иш кылды + акциялар, баалар.
-- Экран кирбей туруп ачылат, ошондуктан бул функция акча суммаларын, кардарлардын аттарын жана чектерди БЕРБЕЙТ —
-- мастердин аты, сүрөтү, адистиги, келген / кеткен убактысы жана бүгүнкү иштеринин САНЫ гана.
-- 049 жана 051'ден кийин иштетиңиз. Кайра иштетсе зыяны жок.

do $$
begin
  if to_regclass('public.master_jobs') is null then
    raise exception 'Адегенде 051_master_jobs.sql файлын иштетиңиз, андан кийин бул файлды (052) кайра иштетиңиз.';
  end if;
end $$;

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
     where m.active and (coalesce(trim(p_branch), '') = '' or m.branch = trim(p_branch))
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
