-- 042: Ар бир партнер өзүнүн банк реквизитин жазат — Jorgo акчаны ошол банкка которот.
-- Реквизитти партнер өзү жана админ гана көрөт. Өзгөртүлсө — админге жана партнерге билдирме.
-- Ар бир төлөмдө кайсы банкка / кайсы номерге которулганы сакталат.

-- 1) Партнердун банк реквизити
create table if not exists public.partner_bank (
  owner_id   uuid primary key references auth.users (id) on delete cascade,
  bank       text not null check (bank in ('mbank','odengi','bakai','optima','demir','kicb','rsk','aiyl','kompanion','elsom','balance','megapay','cash','other')),
  bank_name  text not null default '' check (char_length(bank_name) <= 60),  -- 'other' болсо банктын аты
  account    text not null default '' check (char_length(account) <= 40),    -- телефон, карта же эсеп номери
  holder     text not null default '' check (char_length(holder) <= 80),     -- алуучунун аты-жөнү
  updated_at timestamptz not null default now(),
  check (bank = 'cash' or length(regexp_replace(account, '\D', '', 'g')) between 6 and 34),
  check (bank = 'cash' or char_length(trim(holder)) >= 2),
  check (bank <> 'other' or char_length(trim(bank_name)) >= 2)
);
alter table public.partner_bank enable row level security;
drop policy if exists "bank read" on public.partner_bank;
create policy "bank read" on public.partner_bank for select to authenticated using (owner_id = auth.uid() or public.is_admin());
drop policy if exists "bank insert" on public.partner_bank;
create policy "bank insert" on public.partner_bank for insert to authenticated with check (owner_id = auth.uid() or public.is_admin());
drop policy if exists "bank update" on public.partner_bank;
create policy "bank update" on public.partner_bank for update to authenticated
  using (owner_id = auth.uid() or public.is_admin()) with check (owner_id = auth.uid() or public.is_admin());

create or replace function public.partner_bank_label(b text, n text)
returns text language sql immutable as $$
  select case b when 'mbank' then 'MBank' when 'odengi' then 'O!Деньги' when 'bakai' then 'Бакай Банк'
    when 'optima' then 'Optima Bank' when 'demir' then 'Демир Банк' when 'kicb' then 'KICB' when 'rsk' then 'РСК Банк'
    when 'aiyl' then 'Айыл Банк' when 'kompanion' then 'Компаньон' when 'elsom' then 'Элсом' when 'balance' then 'Balance.kg'
    when 'megapay' then 'MegaPay' when 'cash' then 'Накталай' else coalesce(nullif(n, ''), 'Башка банк') end
$$;

-- Өзгөртүү → админдерге жана партнердун өзүнө билдирме (бирөө жашыруун алмаштырса билинет)
create or replace function public.partner_bank_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare who text;
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.owner_id := old.owner_id;
    if (new.bank, new.bank_name, new.account, new.holder) is not distinct from (old.bank, old.bank_name, old.account, old.holder) then return new; end if;
  end if;
  select coalesce(nullif(full_name, ''), phone, '') into who from public.profiles where id = new.owner_id;
  perform public.notify_admins(
    case when tg_op = 'INSERT' then 'Партнер банк реквизитин кошту' else 'Партнер банк реквизитин өзгөрттү ⚠️' end,
    coalesce(who, '') || ' · ' ||
      case when tg_op = 'UPDATE' then public.partner_bank_label(old.bank, old.bank_name) || ' ' || old.account || ' → ' else '' end ||
      public.partner_bank_label(new.bank, new.bank_name) || ' ' || new.account,
    '/admin/partner/' || new.owner_id);
  if tg_op = 'UPDATE' then
    perform public.notify_user(new.owner_id, 'Банк реквизитиңиз өзгөрдү',
      case when new.bank = 'cash' then 'Эми акча накталай берилет.' else 'Эми акча ' || public.partner_bank_label(new.bank, new.bank_name) || ' ' || new.account || ' дарегине которулат.' end ||
      ' Сиз өзгөртпөсөңүз — Jorgo''го дароо кабарлаңыз.', 'info');
  end if;
  return new;
end $$;
drop trigger if exists partner_bank_notify on public.partner_bank;
create trigger partner_bank_notify before insert or update on public.partner_bank for each row execute function public.partner_bank_notify();

-- 2) Төлөмдө: кайсы банкка, кайсы номерге которулду
alter table public.partner_payouts add column if not exists bank text not null default '' check (char_length(bank) <= 60);
alter table public.partner_payouts add column if not exists account text not null default '' check (char_length(account) <= 40);

drop function if exists public.admin_add_payout(uuid, integer, text, text, date, date);
create or replace function public.admin_add_payout(p_owner uuid, p_amount integer, p_screenshot text, p_note text default '', p_from date default null, p_to date default null, p_bank text default null, p_account text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare new_id uuid; b public.partner_bank; lbl text; acc text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_screenshot is not null and p_screenshot not like p_owner::text || '/%' and p_screenshot not like 'data:%' then raise exception 'bad_screenshot'; end if;
  select * into b from public.partner_bank where owner_id = p_owner;
  -- Админ башка жол жазбаса — партнердун сакталган реквизити алынат
  lbl := left(coalesce(nullif(trim(p_bank), ''), case when b.owner_id is not null then public.partner_bank_label(b.bank, b.bank_name) end, ''), 60);
  acc := left(case when nullif(trim(p_bank), '') is not null then coalesce(trim(p_account), '') else coalesce(b.account, '') end, 40);
  insert into public.partner_payouts (owner_id, amount, period_from, period_to, screenshot, note, bank, account)
  values (p_owner, p_amount, p_from, p_to, nullif(p_screenshot, ''), left(coalesce(p_note, ''), 300), lbl, acc)
  returning id into new_id;
  perform public.notify_user(p_owner, 'Jorgo сизге акча которду 💸',
    p_amount || ' сом' || case when lbl <> '' then ' → ' || lbl || case when acc <> '' then ' ' || acc else '' end else '' end ||
    case when p_from is not null then ' · ' || to_char(p_from, 'DD.MM') || '–' || to_char(coalesce(p_to, p_from), 'DD.MM') else '' end ||
    ' · скриншоту «Менин кирешем» бөлүмүндө', 'info');
  return new_id;
end $$;
revoke all on function public.admin_add_payout(uuid, integer, text, text, date, date, text, text) from public, anon;
grant execute on function public.admin_add_payout(uuid, integer, text, text, date, date, text, text) to authenticated;
