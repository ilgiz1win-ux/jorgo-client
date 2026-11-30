-- Выезд кызматын админ убактылуу өчүрүп, кайра күйгүзө алат.
-- settings таблицасында key = 'outcall', value = {"enabled": true|false, "note": "кардарга себеп"}.
-- Өчүк кезде сервер жаңы выезд заказын кабыл албайт (колдонмо эски болсо да); точкага алып келүү иштей берет.
-- Мурунтан берилген выезд заказдары өзгөрбөйт. 021–034 иштетилгенден кийин иштетиңиз. Кайра иштетсе зыяны жок.

insert into public.settings (key, value)
values ('outcall', jsonb_build_object('enabled', true, 'note', ''))
on conflict (key) do nothing;

create or replace function public.outcall_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select coalesce((select (value->>'enabled')::boolean from public.settings where key = 'outcall'), true); $$;
grant execute on function public.outcall_enabled() to anon, authenticated;

-- 021деги текшерүүгө «выезд өчүкпү?» деген текшерүү кошулду
create or replace function public.repairs_outcall_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare fee integer := public.outcall_fee();
begin
  new.arrived_at := null;
  if not new.outcall then new.outcall_fee := null; return new; end if;
  if not public.outcall_enabled() then raise exception 'outcall_disabled'; end if;
  if new.user_id is null then raise exception 'outcall_login_required'; end if;
  if public.wallet_balance_of(new.user_id) < fee then raise exception 'outcall_low_balance'; end if;
  new.outcall_fee := fee;
  return new;
end $$;
drop trigger if exists repairs_outcall_check on public.repair_requests;
create trigger repairs_outcall_check before insert on public.repair_requests for each row execute function public.repairs_outcall_check();
