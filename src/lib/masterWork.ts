import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BikeRepair } from './bikeRepairs';
import { supabase } from './supabase';

// Мастерлердин иши (047): пайыз, төлөм реквизити (QR), которулган акча, жумушка келген убакыт, выезд
export type MasterPay = { masterId: string; percent: number; bank: string; account: string; qrUrl: string };
export type MasterPayout = { id: string; createdAt: string; masterId: string; amount: number; method: string; note: string; staff: string };
export type MasterShift = { id: string; masterId: string; day: string; startedAt: string; endedAt?: string; branch: string };
// Бир күндүн сменалары, эртеңки биринчи (бир күндө бир нече жолу келип-кетсе болот)
export const shiftsOfDay = (list: MasterShift[], day: string, masterId?: string) =>
  list.filter((s) => s.day === day && (!masterId || s.masterId === masterId)).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
export const shiftsText = (list: MasterShift[]) => list.map((s) => `${hhmm(s.startedAt)}–${s.endedAt ? hhmm(s.endedAt) : '…'}`).join(', ');

export const DEFAULT_PERCENT = 50;
const L_PAY = 'jorgo.local.masterPay';
const L_PAYOUTS = 'jorgo.local.masterPayouts';
const L_SHIFTS = 'jorgo.local.masterShifts';
const L_MASTERS = 'jorgo.local.masters';

async function read<T>(k: string, d: T): Promise<T> {
  try {
    const v = await AsyncStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
}
const write = (k: string, v: unknown) => AsyncStorage.setItem(k, JSON.stringify(v));
const sqlErr = (m: string) => (/master_pay|master_payouts|master_shifts|master_shift|master_set_outcall|my_admin_master_id|function/.test(m) ? 'SQL иштетиле элек (047_master_work.sql)' : m);
const fail = (e: { message: string }) => {
  throw new Error(sqlErr(e.message));
};

// Бишкек боюнча бүгүнкү күн: "2026-12-28"
export const bishkekDay = (d: Date = new Date()) => new Date(d.getTime() + 6 * 3600000).toISOString().slice(0, 10);
export const hhmm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' }) : '');

// ---- Пайыз жана реквизит ----
export async function fetchMasterPays(): Promise<Record<string, MasterPay>> {
  if (!supabase) return read(L_PAY, {} as Record<string, MasterPay>);
  const { data, error } = await supabase.from('master_pay').select('*');
  if (error) return {};
  return Object.fromEntries(
    (data as { master_id: string; percent: number; bank: string; account: string; qr_url: string }[]).map((r) => [r.master_id, { masterId: r.master_id, percent: r.percent, bank: r.bank, account: r.account, qrUrl: r.qr_url }]),
  );
}
export const payOf = (pays: Record<string, MasterPay>, id: string): MasterPay => pays[id] ?? { masterId: id, percent: DEFAULT_PERCENT, bank: '', account: '', qrUrl: '' };

// Админ: пайызды жана реквизитти сактоо
export async function saveMasterPay(p: MasterPay): Promise<void> {
  const v = { ...p, percent: Math.min(100, Math.max(0, Math.round(p.percent))) };
  if (!supabase) {
    const all = await read(L_PAY, {} as Record<string, MasterPay>);
    all[p.masterId] = v;
    return write(L_PAY, all);
  }
  const { error } = await supabase.from('master_pay').upsert({ master_id: v.masterId, percent: v.percent, bank: v.bank.trim(), account: v.account.trim(), qr_url: v.qrUrl, updated_at: new Date().toISOString() });
  if (error) fail(error);
}

// Мастер өз реквизитин коёт (пайыз өзгөрбөйт)
export async function saveMyPay(masterId: string, bank: string, account: string, qrUrl: string): Promise<void> {
  if (!supabase) {
    const all = await read(L_PAY, {} as Record<string, MasterPay>);
    all[masterId] = { ...payOf(all, masterId), bank, account, qrUrl };
    return write(L_PAY, all);
  }
  const { error } = await supabase.rpc('master_pay_set_self', { p_bank: bank.trim(), p_account: account.trim(), p_qr: qrUrl });
  if (error) fail(error);
}

// ---- Которулган акча ----
export async function fetchPayouts(masterId?: string): Promise<MasterPayout[]> {
  if (!supabase) return (await read<MasterPayout[]>(L_PAYOUTS, [])).filter((p) => !masterId || p.masterId === masterId);
  let q = supabase.from('master_payouts').select('*').order('created_at', { ascending: false }).limit(500);
  if (masterId) q = q.eq('master_id', masterId);
  const { data, error } = await q;
  if (error) return [];
  return (data as { id: string; created_at: string; master_id: string; amount: number; method: string; note: string; staff: string }[]).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    masterId: r.master_id,
    amount: r.amount,
    method: r.method,
    note: r.note,
    staff: r.staff,
  }));
}

export async function addPayout(masterId: string, amount: number, method: string, note: string): Promise<void> {
  if (!(amount > 0)) throw new Error('Сумманы жазыңыз');
  if (!supabase) {
    const l = await read<MasterPayout[]>(L_PAYOUTS, []);
    l.unshift({ id: String(Date.now()), createdAt: new Date().toISOString(), masterId, amount, method, note, staff: 'admin' });
    return write(L_PAYOUTS, l);
  }
  const { error } = await supabase.rpc('admin_master_payout_add', { p_master: masterId, p_amount: Math.round(amount), p_method: method, p_note: note });
  if (error) fail(error);
}

export async function deletePayout(id: string): Promise<void> {
  if (!supabase) return write(L_PAYOUTS, (await read<MasterPayout[]>(L_PAYOUTS, [])).filter((p) => p.id !== id));
  const { error } = await supabase.rpc('admin_master_payout_delete', { p_id: id });
  if (error) fail(error);
}

// ---- Жумушка чыгуу ----
export async function fetchShifts(sinceDay: string, masterId?: string): Promise<MasterShift[]> {
  if (!supabase) return (await read<MasterShift[]>(L_SHIFTS, [])).map((s) => ({ ...s, id: s.id ?? s.startedAt })).filter((s) => s.day >= sinceDay && (!masterId || s.masterId === masterId));
  let q = supabase.from('master_shifts').select('*').gte('day', sinceDay).order('started_at', { ascending: false }).limit(1000);
  if (masterId) q = q.eq('master_id', masterId);
  const { data, error } = await q;
  if (error) return [];
  return (data as { id: string; master_id: string; day: string; started_at: string; ended_at: string | null; branch: string }[]).map((r) => ({
    id: r.id,
    masterId: r.master_id,
    day: r.day,
    startedAt: r.started_at,
    endedAt: r.ended_at ?? undefined,
    branch: r.branch,
  }));
}

export async function shiftStart(masterId: string, branch: string): Promise<string> {
  if (!supabase) {
    const l = await read<MasterShift[]>(L_SHIFTS, []);
    const day = bishkekDay();
    const ex = l.find((s) => s.masterId === masterId && s.day === day && !s.endedAt);
    if (ex) return ex.startedAt;
    const now = new Date().toISOString();
    const s = { id: now, masterId, day, startedAt: now, branch };
    l.unshift(s);
    await write(L_SHIFTS, l);
    return s.startedAt;
  }
  const { data, error } = await supabase.rpc('master_shift_start');
  if (error) fail(error);
  return String(data);
}

export async function shiftEnd(masterId: string): Promise<void> {
  if (!supabase) {
    const l = await read<MasterShift[]>(L_SHIFTS, []);
    const s = l.find((x) => x.masterId === masterId && !x.endedAt);
    if (s && !s.endedAt) s.endedAt = new Date().toISOString();
    return write(L_SHIFTS, l);
  }
  const { error } = await supabase.rpc('master_shift_end');
  if (error) fail(error);
}

// ---- Выезд ----
export async function setMyOutcall(masterId: string, on: boolean): Promise<void> {
  if (!supabase) {
    const l = await read<{ id: string; outcall: boolean }[]>(L_MASTERS, []);
    const m = l.find((x) => x.id === masterId);
    if (m) m.outcall = on;
    return write(L_MASTERS, l);
  }
  const { error } = await supabase.rpc('master_set_outcall', { p_on: on });
  if (error) fail(error);
}

// ---- Эсеп: кызмат (услуга) суммасы × пайыз ----
export type WorkSum = { repairs: number; services: number; servicesSum: number; partsSum: number; earned: number };
export const isMine = (r: BikeRepair, m: { id: string; name: string }) => (r.masterId ? r.masterId === m.id : r.master.trim() === m.name.trim());
export function workOf(list: BikeRepair[], m: { id: string; name: string }, percent: number): WorkSum {
  const s: WorkSum = { repairs: 0, services: 0, servicesSum: 0, partsSum: 0, earned: 0 };
  for (const r of list) {
    if (!isMine(r, m)) continue;
    s.repairs += 1;
    s.services += r.services.length;
    s.servicesSum += r.services.reduce((a, l) => a + Math.max(0, l.price), 0);
    s.partsSum += r.parts.reduce((a, l) => a + Math.max(0, l.price) * Math.max(1, l.qty ?? 1), 0);
  }
  s.earned = Math.round((s.servicesSum * percent) / 100);
  return s;
}
