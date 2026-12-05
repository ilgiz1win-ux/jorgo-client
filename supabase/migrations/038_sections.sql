-- Админ бөлүмдөрдү убактылуу өчүрүп / күйгүзө алат: Оңдоо (точкага алып келүү), Ижара, Велосипед сатуу (жарыялар).
-- settings, key = 'sections': {"repair": {"enabled": true, "note": ""}, "rent": {...}, "sell": {...}}
-- Выезд мурдагыдай өзүнчө (035, key = 'outcall').
-- Өчүк бөлүмгө сервер жаңы заказ кабыл албайт (колдонмо эски болсо да). Мурунку заказдарга тийбейт.
-- 035–037 иштетилгенден кийин иштетиңиз. Кайра иштетсе зыяны жок.

insert into public.settings (key, value)
values ('sections', jsonb_build_object(
  'repair', jsonb_build_object('enabled', true, 'note', ''),
  'rent',   jsonb_build_object('enabled', true, 'note', ''),
  'sell',   jsonb_build_object('enabled', true, 'note', '')))
on conflict (key) do nothing;

create or replace function public.section_enabled(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select coalesce((select (value->p_name->>'enabled')::boolean from public.settings where key = 'sections'), true); $$;
grant execute on function public.section_enabled(text) to anon, authenticated;

-- Оңдоо (точкага алып келүү): выезд эмес жаңы заказ
create or replace function public.repairs_section_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce(new.outcall, false) and not public.section_enabled('repair') then raise exception 'repair_disabled'; end if;
  return new;
end $$;
drop trigger if exists repairs_section_check on public.repair_requests;
drop trigger if exists a_repairs_section_check on public.repair_requests;
create trigger a_repairs_section_check before insert on public.repair_requests for each row execute function public.repairs_section_check();

-- Ижара: жаңы өтүнмө (админ өзү түзсө — уруксат)
create or replace function public.rent_section_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.section_enabled('rent') and not public.is_admin() then raise exception 'rent_disabled'; end if;
  return new;
end $$;
-- «a_» — башка текшерүүлөрдөн мурун иштесин (триггерлер алфавит боюнча)
drop trigger if exists rent_section_check on public.rental_requests;
drop trigger if exists a_rent_section_check on public.rental_requests;
create trigger a_rent_section_check before insert on public.rental_requests for each row execute function public.rent_section_check();

-- Велосипед сатуу: жаңы жарыя
create or replace function public.sell_section_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.section_enabled('sell') then raise exception 'sell_disabled'; end if;
  return new;
end $$;
drop trigger if exists sell_section_check on public.listings;
create trigger sell_section_check before insert on public.listings for each row execute function public.sell_section_check();
