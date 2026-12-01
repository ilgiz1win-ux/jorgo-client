-- Сайт аркылуу push-билдирме (веб-push): Android'деги Chrome жана башкы экранга кошулган сайт (iPhone, iOS 16.4+).
-- Браузер жазылганда (endpoint + ачкычтар) ушул жерге сакталат; билдирме чыкканда «web-push» Edge Function'у жөнөтөт.
-- VAPID ачкычтарын функция өзү бир жолу жаратып ушул жерге сактайт — аларды эч ким колу менен киргизбейт.
-- 012 (push) жана 031–035 иштетилгенден кийин иштетиңиз. Кайра иштетсе зыяны жок.

-- 1) Жазылуулар (браузерлер)
create table if not exists public.web_push_subs (
  endpoint   text primary key check (endpoint like 'https://%' and char_length(endpoint) < 1000),
  p256dh     text not null check (char_length(p256dh) < 200),
  auth       text not null check (char_length(auth) < 100),
  user_id    uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists web_push_subs_user on public.web_push_subs (user_id);
alter table public.web_push_subs enable row level security;
drop policy if exists "web push admin count" on public.web_push_subs;
create policy "web push admin count" on public.web_push_subs for select to authenticated using (public.is_admin());

-- 2) Жөндөөлөр: VAPID ачкычтары (функция жаратат) жана функцияны чакыруучу жашыруун белги. Эч ким окуй албайт.
create table if not exists public.web_push_config (
  id           integer primary key default 1 check (id = 1),
  public_key   text,
  private_key  text,
  hook_secret  text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  function_url text not null default 'https://fnrexohuaephebnxcgrs.supabase.co/functions/v1/web-push'
);
alter table public.web_push_config enable row level security;
revoke all on table public.web_push_config from anon, authenticated;
insert into public.web_push_config (id) values (1) on conflict (id) do nothing;

-- 3) Браузер жазылат / жазылуудан чыгат (кирбеген конок да жазыла алат; кирсе — аккаунтуна байланат)
create or replace function public.register_web_push(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_endpoint is null or p_endpoint not like 'https://%' or char_length(p_endpoint) >= 1000
     or coalesce(p_p256dh, '') = '' or char_length(p_p256dh) >= 200 or coalesce(p_auth, '') = '' or char_length(p_auth) >= 100 then
    raise exception 'bad subscription';
  end if;
  insert into public.web_push_subs (endpoint, p256dh, auth, user_id, updated_at)
  values (p_endpoint, p_p256dh, p_auth, auth.uid(), now())
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth,
    user_id = coalesce(auth.uid(), public.web_push_subs.user_id), updated_at = now();
end $$;
revoke all on function public.register_web_push(text, text, text) from public;
grant execute on function public.register_web_push(text, text, text) to anon, authenticated;

create or replace function public.unregister_web_push(p_endpoint text)
returns void
language sql
security definer
set search_path = public
as $$ delete from public.web_push_subs where endpoint = p_endpoint; $$;
revoke all on function public.unregister_web_push(text) from public;
grant execute on function public.unregister_web_push(text) to anon, authenticated;

-- 4) Жөнөтүү: p_user = null — бардык жазылгандарга, болбосо ошол адамдын браузерлерине
create or replace function public.send_web_push(p_user uuid, p_title text, p_body text, p_link text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.web_push_config;
begin
  if not exists (select 1 from public.web_push_subs where p_user is null or user_id = p_user) then return; end if;
  select * into c from public.web_push_config where id = 1;
  if c.id is null or c.public_key is null then return; end if;
  begin
    perform net.http_post(
      url := c.function_url,
      body := jsonb_build_object('user_id', p_user, 'title', p_title, 'body', coalesce(p_body, ''), 'link', p_link),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', c.hook_secret),
      timeout_milliseconds := 15000
    );
  exception when others then
    raise notice 'веб-push жөнөтүлгөн жок: %', sqlerrm;
  end;
end $$;
revoke all on function public.send_web_push(uuid, text, text, text) from public, anon, authenticated;

-- 5) Мурунку push (APK) менен кошо сайтка да
create or replace function public.broadcasts_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.send_push(array(select token from public.push_tokens), new.title, new.body, jsonb_build_object('link', coalesce(new.link, '/news')));
  perform public.send_web_push(null, new.title, new.body, coalesce(new.link, '/news'));
  return new;
end $$;

create or replace function public.notifications_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.send_push(array(select token from public.push_tokens where user_id = new.user_id), new.title, new.body,
    jsonb_build_object('link', coalesce(new.link, '/account/notifications')));
  perform public.send_web_push(new.user_id, new.title, new.body, coalesce(new.link, '/account/notifications'));
  return new;
end $$;
