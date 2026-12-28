-- Мастер кардардын колдонмосуна (сайтка) өз Gmail'и менен кирсе — колдонмо мастер режимине өтөт.
-- Мурда мастер колдонмодо телефон+сырсөз аккаунту (@master.jorgo.app) менен гана таанылчу. Эми админ
-- «Мастерлер» бөлүмүндө Gmail'ин жазган мастер да таанылат: «Мастер» табы, заказдар, выезд, жумушка чыгуу.
-- 047 иштетилгенден кийин иштетиңиз. Кайра иштетсе зыяны жок.
create or replace function public.my_master_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    -- эски жол: админ түзгөн телефон аккаунту (панели ачык болсо)
    (select a.master_id from public.master_accounts a
       join auth.users u on u.id = a.user_id
      where a.user_id = auth.uid() and a.panel_open and u.email like '%@master.jorgo.app'),
    -- жаңы жол: админ Gmail'ин жазган мастер
    (select ad.master_id from public.admins ad
      where ad.user_id = auth.uid() and ad.role = 'branch' and ad.master_id is not null)
  );
$$;
revoke all on function public.my_master_id() from public;
grant execute on function public.my_master_id() to authenticated;
