import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { localBalanceOf, localUserId, localWalletAdd } from './wallet';

// 050: партнердун велосипед лимити (10 акысыз, андан ашыгы — ар бир кошумча велосипедге айлык / жылдык акы)
// жана ижарачынын партнерге түз төлөмү (скриншот менен).

export type PlanCfg = { freeBikes: number; monthPrice: number; yearPrice: number };
export const DEFAULT_PLAN_CFG: PlanCfg = { freeBikes: 10, monthPrice: 200, yearPrice: 2000 };
export type PlanPeriod = 'month' | 'year';
export type Plan = { id: string; slots: number; period: PlanPeriod; amount: number; startsAt: string; endsAt: string };
export type PlanStatus = PlanCfg & { paidSlots: number; limit: number; used: number; active: number; plans: Plan[] };

const L_CFG = 'jorgo.local.partnerPlanCfg';
const L_PLANS = 'jorgo.local.partnerPlans';
const L_PAYS = 'jorgo.local.listingPayments';
const read = async <T,>(k: string, d: T): Promise<T> => {
  try {
    const v = await AsyncStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => AsyncStorage.setItem(k, JSON.stringify(v)).catch(() => {});
const sqlMissing = (m: string) => /partner_plan|function .* does not exist|schema cache|booking_pay|listing_payments/.test(m);
const fail = (m: string): never => {
  throw new Error(sqlMissing(m) ? 'SQL иштетиле элек (050_partner_plans_direct_pay.sql)' : m);
};

// ---------- Тариф (админ өзгөртөт) ----------
const normCfg = (v: Partial<PlanCfg> | null | undefined): PlanCfg => ({
  freeBikes: Math.max(0, Math.round(Number(v?.freeBikes ?? DEFAULT_PLAN_CFG.freeBikes))),
  monthPrice: Math.max(0, Math.round(Number(v?.monthPrice ?? DEFAULT_PLAN_CFG.monthPrice))),
  yearPrice: Math.max(0, Math.round(Number(v?.yearPrice ?? DEFAULT_PLAN_CFG.yearPrice))),
});
export async function getPlanCfg(): Promise<PlanCfg> {
  if (!supabase) return normCfg(await read<PlanCfg>(L_CFG, DEFAULT_PLAN_CFG));
  const { data } = await supabase.from('settings').select('value').eq('key', 'partnerPlan').maybeSingle();
  return normCfg(data?.value as PlanCfg | null);
}
export async function savePlanCfg(c: PlanCfg): Promise<void> {
  const v = normCfg(c);
  if (!supabase) return write(L_CFG, v);
  const { error } = await supabase.from('settings').upsert({ key: 'partnerPlan', value: v });
  if (error) throw error;
}

// ---------- Партнердун лимити ----------
const LIMIT_STATUSES = ['pending', 'active', 'sold', 'hidden'];
const activeNow = (p: Plan) => Date.parse(p.startsAt) <= Date.now() && Date.now() < Date.parse(p.endsAt);
// Демо: listings.ts да колдонот (жарыя берүүдө лимит)
export async function localBikeLimit(uid: string): Promise<{ used: number; limit: number }> {
  const cfg = await getPlanCfg();
  const plans = (await read<(Plan & { ownerId: string })[]>(L_PLANS, [])).filter((p) => p.ownerId === uid);
  const list = await read<{ userId: string; kind?: string; status: string }[]>('jorgo.local.listings', []);
  const used = list.filter((l) => l.userId === uid && l.kind === 'rent' && LIMIT_STATUSES.includes(l.status)).length;
  return { used, limit: cfg.freeBikes + plans.filter(activeNow).reduce((s, p) => s + p.slots, 0) };
}
export async function fetchPlanStatus(): Promise<PlanStatus> {
  if (!supabase) {
    const uid = (await localUserId()) ?? '';
    const cfg = await getPlanCfg();
    const plans = (await read<(Plan & { ownerId: string })[]>(L_PLANS, [])).filter((p) => p.ownerId === uid);
    const { used, limit } = await localBikeLimit(uid);
    const list = await read<{ userId: string; kind?: string; status: string }[]>('jorgo.local.listings', []);
    const active = list.filter((l) => l.userId === uid && l.kind === 'rent' && ['pending', 'active', 'sold'].includes(l.status)).length;
    return { ...cfg, paidSlots: limit - cfg.freeBikes, limit, used, active, plans };
  }
  const { data, error } = await supabase.rpc('partner_plan_status');
  if (error) fail(error.message);
  return data as PlanStatus;
}
export const planPrice = (cfg: PlanCfg, slots: number, period: PlanPeriod) => slots * (period === 'year' ? cfg.yearPrice : cfg.monthPrice);

// Кошумча орун сатып алуу (Jorgo балансынан). Ката: 'low_balance'
export async function buyPlan(slots: number, period: PlanPeriod): Promise<void> {
  if (!supabase) {
    const uid = await localUserId();
    if (!uid) throw new Error('login');
    const amount = planPrice(await getPlanCfg(), slots, period);
    if (amount > 0 && (await localBalanceOf(uid)) < amount) throw new Error('low_balance');
    const start = new Date();
    const end = new Date(start);
    if (period === 'year') end.setFullYear(end.getFullYear() + 1);
    else end.setMonth(end.getMonth() + 1);
    const l = await read<(Plan & { ownerId: string })[]>(L_PLANS, []);
    l.unshift({ id: String(Date.now()), ownerId: uid, slots, period, amount, startsAt: start.toISOString(), endsAt: end.toISOString() });
    await write(L_PLANS, l);
    if (amount > 0) await localWalletAdd(uid, -amount, 'adjust', `Кошумча велосипед орду: ${slots} шт · ${period === 'year' ? '1 жыл' : '1 ай'}`);
    return;
  }
  const { error } = await supabase.rpc('partner_plan_buy', { p_slots: slots, p_period: period });
  if (error) {
    if (/low_balance/.test(error.message)) throw new Error('low_balance');
    fail(error.message);
  }
}

// ---------- Түз төлөм ----------
export type PayInfo = { mode: 'jorgo' | 'direct'; dailyPrice?: number; bank?: string; account?: string; holder?: string; qrUrl?: string; sent?: number; confirmed?: number };
export type LPayStatus = 'sent' | 'confirmed' | 'rejected';
export type LPayment = { id: string; createdAt: string; bookingId: string; listingId: string; userId: string; ownerId: string; amount: number; screenshot: string; note: string; status: LPayStatus; ownerNote: string };
type PRow = { id: string; created_at: string; booking_id: string; listing_id: string; user_id: string; owner_id: string; amount: number; screenshot: string; note: string; status: LPayStatus; owner_note: string };
const fromRow = (r: PRow): LPayment => ({ id: r.id, createdAt: r.created_at, bookingId: r.booking_id, listingId: r.listing_id, userId: r.user_id, ownerId: r.owner_id, amount: r.amount, screenshot: r.screenshot, note: r.note ?? '', status: r.status, ownerNote: r.owner_note ?? '' });

export async function fetchPayInfo(bookingId: string): Promise<PayInfo> {
  if (!supabase) {
    const b = (await read<{ id: string; ownerId: string; payMode?: 'jorgo' | 'direct'; dailyPrice?: number }[]>('jorgo.local.listingBookings', [])).find((x) => x.id === bookingId);
    if (!b || b.payMode !== 'direct') return { mode: 'jorgo', dailyPrice: b?.dailyPrice };
    const bank = (await read<Record<string, { bank: string; bankName: string; account: string; holder: string; qrUrl?: string }>>('jorgo.local.partnerBank', {}))[b.ownerId];
    const pays = (await read<LPayment[]>(L_PAYS, [])).filter((p) => p.bookingId === bookingId);
    const { bankLabel } = await import('./partnerEarnings');
    return {
      mode: 'direct',
      dailyPrice: b.dailyPrice,
      bank: bank ? bankLabel(bank as never) : '',
      account: bank?.account ?? '',
      holder: bank?.holder ?? '',
      qrUrl: bank?.qrUrl ?? '',
      sent: pays.filter((p) => p.status !== 'rejected').reduce((s, p) => s + p.amount, 0),
      confirmed: pays.filter((p) => p.status === 'confirmed').reduce((s, p) => s + p.amount, 0),
    };
  }
  const { data, error } = await supabase.rpc('booking_pay_info', { p_booking: bookingId });
  if (error) {
    if (sqlMissing(error.message)) return { mode: 'jorgo' };
    throw new Error(error.message);
  }
  return data as PayInfo;
}
export async function fetchPayments(bookingId: string): Promise<LPayment[]> {
  if (!supabase) return (await read<LPayment[]>(L_PAYS, [])).filter((p) => p.bookingId === bookingId);
  const { data, error } = await supabase.from('listing_payments').select('*').eq('booking_id', bookingId).order('created_at', { ascending: false }).limit(100);
  if (error) return [];
  return (data as PRow[]).map(fromRow);
}
// Ижарачы: «Төлөдүм» (скриншот — жабык папкадагы жол, pickReceipt'тен)
export async function sendPayment(b: { id: string; listingId: string; userId: string; ownerId: string }, amount: number, screenshot: string, note: string): Promise<void> {
  if (!supabase) {
    const l = await read<LPayment[]>(L_PAYS, []);
    l.unshift({ id: String(Date.now()), createdAt: new Date().toISOString(), bookingId: b.id, listingId: b.listingId, userId: b.userId, ownerId: b.ownerId, amount, screenshot, note: note.trim(), status: 'sent', ownerNote: '' });
    return write(L_PAYS, l);
  }
  const { error } = await supabase.rpc('booking_pay_send', { p_booking: b.id, p_amount: amount, p_screenshot: screenshot, p_note: note.trim() });
  if (error) fail(error.message);
}
// Партнер: «Алдым ✅» / «Келген жок»
export async function decidePayment(id: string, ok: boolean, note = ''): Promise<void> {
  if (!supabase) {
    const l = await read<LPayment[]>(L_PAYS, []);
    await write(L_PAYS, l.map((p) => (p.id === id && p.status === 'sent' ? { ...p, status: ok ? ('confirmed' as const) : ('rejected' as const), ownerNote: note.trim() } : p)));
    return;
  }
  const { error } = await supabase.rpc('booking_pay_decide', { p_id: id, p_ok: ok, p_note: note.trim() });
  if (error) fail(error.message);
}

// Ээсинин төлөм жолу (брондоодон мурун кардарга көрсөтүү үчүн)
export async function fetchOwnerPayMode(ownerId: string): Promise<'jorgo' | 'direct'> {
  if (!supabase) return (await read<Record<string, { payMode?: 'jorgo' | 'direct' }>>('jorgo.local.partnerBank', {}))[ownerId]?.payMode ?? 'jorgo';
  const { data, error } = await supabase.rpc('partner_pay_mode', { p_owner: ownerId });
  return error ? 'jorgo' : ((data as 'jorgo' | 'direct') ?? 'jorgo');
}
