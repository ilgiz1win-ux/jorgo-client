-- Мастердин күндүк иш отчету: ижарадан башка эмне иш кылды (кардардын велосипедин оңдоо, запчасть сатуу,
-- выезд ж.б.), канча алды, акча кайда түштү (накталай / MBank / O!Деньги / банк / карта) жана чектин сүрөтү.
-- Акча мастердин жеке эсебине эч качан түшпөйт — Jorgo аркылуу гана (кассага же Jorgo'нун эсебине).
-- Админ барбай туруп «Мастерлердин иши» бетинен ар бир күндү көрөт, чекти ачат, «Текшерилди ✅» же «Маселе бар» дейт.
-- 048'ден кийин иштетиңиз. Кайра иштетсе зыяны жок.

create table if not exists public.master_jobs (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  day         date not null default ((now() at time zone 'Asia/Bishkek')::date),
  master_id   text not null references public.masters (id) on delete cascade,
  user_id     uuid not null default auth.uid(),
  kind        text not null check (kind in ('repair', 'parts', 'outcall', 'other')),
  title       text not null check (char_length(title) between 2 and 200),
  customer    text not null default '' check (char_length(customer) <= 100),
  services_sum integer not null default 0 check (services_sum between 0 and 10000000),
  parts_sum   integer not null default 0 check (parts_sum between 0 and 10000000),
  pay_method  text not null check (pay_method in ('cash', 'mbank', 'odengi', 'bank', 'card', 'unpaid')),
  -- акча Jorgo аркылуу гана түшөт (мастердин өзүнө эмес)
  paid_to     text not null default 'jorgo' check (paid_to = 'jorgo'),
  receipt     text not null default '' check (char_length(receipt) <= 300),
  photo       text not null default '' check (char_length(photo) <= 300),
  note        text not null default '' check (char_length(note) <= 500),
  status      text not null default 'new' check (status in ('new', 'checked', 'problem')),
  admin_note  text not null default '' check (char_length(admin_note) <= 300),
  checked_at  timestamptz
);
-- Эски версия иштетилген болсо да: «мастердин өзүнө» деген вариант жок
update public.master_jobs set paid_to = 'jorgo' where paid_to <> 'jorgo';
alter table public.master_jobs drop constraint if exists master_jobs_paid_to_check;
alter table public.master_jobs add constraint master_jobs_paid_to_check check (paid_to = 'jorgo');
create index if not exists master_jobs_master_day on public.master_jobs (master_id, day desc);
create index if not exists master_jobs_day on public.master_jobs (day desc);
alter table public.master_jobs enable row level security;
drop policy if exists "master jobs read" on public.master_jobs;
create policy "master jobs read" on public.master_jobs for select to authenticated
  using (public.is_office_admin() or master_id = public.my_master_id());
-- Жазуу RPC аркылуу гана
revoke insert, update, delete on public.master_jobs from anon, authenticated;

-- Мастер: жумуш кошуу (p_paid_to эски колдонмо үчүн калды, эске алынбайт — ар дайым Jorgo). Накталай эмес төлөмдө чектин сүрөтү милдеттүү.
create or replace function public.master_job_add(
  p_kind text, p_title text, p_customer text, p_services integer, p_parts integer,
  p_method text, p_paid_to text, p_receipt text, p_photo text, p_note text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  mid text := public.my_master_id();
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Bishkek')::date;
  m public.masters;
  n int;
  id_ uuid;
  sum_ int := greatest(coalesce(p_services, 0), 0) + greatest(coalesce(p_parts, 0), 0);
  pfx text := uid::text || '/';
begin
  if mid is null or uid is null then raise exception 'master only'; end if;
  if coalesce(p_receipt, '') <> '' and left(p_receipt, length(pfx)) <> pfx then raise exception 'bad_path'; end if;
  if coalesce(p_photo, '') <> '' and left(p_photo, length(pfx)) <> pfx then raise exception 'bad_path'; end if;
  if p_method not in ('cash', 'unpaid') and sum_ > 0 and coalesce(p_receipt, '') = '' then raise exception 'receipt_required'; end if;
  select count(*) into n from public.master_jobs where master_id = mid and day = today;
  if n >= 100 then raise exception 'too_many'; end if;
  select * into m from public.masters where id = mid;
  insert into public.master_jobs (master_id, user_id, kind, title, customer, services_sum, parts_sum, pay_method, paid_to, receipt, photo, note)
  values (mid, uid, p_kind, trim(p_title), left(trim(coalesce(p_customer, '')), 100), greatest(coalesce(p_services, 0), 0), greatest(coalesce(p_parts, 0), 0),
          p_method, 'jorgo',
          coalesce(p_receipt, ''), coalesce(p_photo, ''), left(trim(coalesce(p_note, '')), 500))
  returning id into id_;
  perform public.notify_admins('🧾 ' || m.name || ': ' || left(trim(p_title), 60),
    sum_ || ' сом · ' || case p_method when 'cash' then 'накталай' when 'mbank' then 'MBank' when 'odengi' then 'O!Деньги'
      when 'bank' then 'банк' when 'card' then 'карта' else 'төлөнгөн жок' end,
    '/admin/master-work', 'job-' || id_);
  return id_;
end $$;
revoke all on function public.master_job_add(text, text, text, integer, integer, text, text, text, text, text) from public, anon;
grant execute on function public.master_job_add(text, text, text, integer, integer, text, text, text, text, text) to authenticated;

-- Мастер: өз жазуусун ошол эле күнү өчүрө алат (админ текшере элек болсо). Админ каалаганын өчүрөт.
create or replace function public.master_job_delete(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare j public.master_jobs;
begin
  select * into j from public.master_jobs where id = p_id;
  if j.id is null then raise exception 'not_found'; end if;
  if not (public.is_office_admin()
          or (j.master_id = public.my_master_id() and j.status = 'new' and j.day = (now() at time zone 'Asia/Bishkek')::date)) then
    raise exception 'forbidden';
  end if;
  delete from public.master_jobs where id = p_id;
end $$;
revoke all on function public.master_job_delete(uuid) from public, anon;
grant execute on function public.master_job_delete(uuid) to authenticated;

-- Админ: текшерүү
create or replace function public.master_job_check(p_id uuid, p_ok boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare j public.master_jobs;
begin
  if not public.is_office_admin() then raise exception 'forbidden'; end if;
  update public.master_jobs set status = case when p_ok then 'checked' else 'problem' end,
         admin_note = left(trim(coalesce(p_note, '')), 300), checked_at = now()
   where id = p_id returning * into j;
  if j.id is null then raise exception 'not_found'; end if;
  if not p_ok then
    perform public.notify_user(j.user_id, '⚠️ Админ жумушуңузду текшерди: маселе бар',
      j.title || case when coalesce(p_note, '') <> '' then ' — ' || trim(p_note) else '' end, 'master', 'jobchk-' || j.id);
  end if;
end $$;
revoke all on function public.master_job_check(uuid, boolean, text) from public, anon;
grant execute on function public.master_job_check(uuid, boolean, text) to authenticated;
