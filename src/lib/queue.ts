import AsyncStorage from '@react-native-async-storage/async-storage';
import { bishkekDay } from './masterWork';
import { supabase } from './supabase';

// 053: электрондук кезек. Номер ар бир точкада күн сайын 101'ден башталат.
export type QService = 'repair' | 'parts' | 'rent' | 'other';
export type QStatus = 'waiting' | 'called' | 'serving' | 'done' | 'skipped' | 'cancelled';
// online — колдонмодон; offline — точкадагы планшеттен же мастер кошкон
export type QSource = 'online' | 'offline';
export const sourceIcon = (s?: QSource) => (s === 'offline' ? '🏪' : '📱');
export const Q_SERVICES: { id: QService; label: string; icon: string }[] = [
  { id: 'repair', label: 'Оңдоо', icon: '🔧' },
  { id: 'parts', label: 'Запчасть сатып алуу', icon: '⚙️' },
  { id: 'rent', label: 'Ижара', icon: '🚲' },
  { id: 'other', label: 'Башка суроо', icon: '💬' },
];
export const qServiceLabel = (s: QService) => Q_SERVICES.find((x) => x.id === s)?.label ?? '';

export type Ticket = { id: string; number: number; branch: string; status: QStatus; service: QService; note: string; source: QSource; masterName: string; calledAt?: string; day: string; ahead: number };
export type QBoardItem = { number: number; service: QService; note: string; source: QSource };
export type QBoard = { called: (QBoardItem & { masterName: string; calledAt: string; status: 'called' | 'serving' })[]; waiting: number; next: QBoardItem[]; done: number };
export type Called = { id: string; number: number; service: QService; name: string; note: string; source: QSource; status: QStatus; waiting: number };

type LT = Ticket & { name: string; userId?: string; masterId?: string; createdAt: string };
const L_Q = 'jorgo.local.queue';
const L_MY = 'jorgo.queue.my';
const read = async <T,>(k: string, d: T): Promise<T> => {
  try {
    const v = await AsyncStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => AsyncStorage.setItem(k, JSON.stringify(v)).catch(() => {});
const fail = (m: string): never => {
  if (/unknown_branch/.test(m)) throw new Error('Мындай точка жок.');
  if (/queue_full/.test(m)) throw new Error('Бүгүнкү кезек толду.');
  if (/forbidden/.test(m)) throw new Error('Мастерлер үчүн гана.');
  throw new Error(/queue_|function|schema cache/.test(m) ? 'SQL иштетиле элек (053_queue.sql)' : m);
};
const today = () => bishkekDay();
const localToday = async () => (await read<LT[]>(L_Q, [])).filter((t) => t.day === today());
const aheadOf = (list: LT[], t: LT) => list.filter((x) => x.branch === t.branch && x.status === 'waiting' && x.number < t.number).length;

// Бул түзмөктөгү акыркы номер (колдонмо жана башкы бет үчүн)
export async function myTicketId(): Promise<string | null> {
  const v = await read<{ id: string; day: string } | null>(L_MY, null);
  return v && v.day === today() ? v.id : null;
}
export const forgetMyTicket = () => AsyncStorage.removeItem(L_MY).catch(() => {});

export async function takeTicket(branch: string, service: QService, name: string, note: string, opts: { remember?: boolean; userId?: string; source?: QSource } = {}): Promise<{ id: string; number: number; ahead: number }> {
  const source: QSource = opts.source ?? 'online';
  let r: { id: string; number: number; ahead: number };
  if (!supabase) {
    const all = await read<LT[]>(L_Q, []);
    const mine = opts.userId ? all.find((t) => t.day === today() && t.userId === opts.userId && t.branch === branch && (t.status === 'waiting' || t.status === 'called' || t.status === 'serving')) : undefined;
    if (mine) r = { id: mine.id, number: mine.number, ahead: aheadOf(all, mine) };
    else {
      const n = Math.max(100, ...all.filter((t) => t.day === today() && t.branch === branch).map((t) => t.number)) + 1;
      const t: LT = { id: 'q' + Date.now(), number: n, branch, status: 'waiting', service, note: note.trim().slice(0, 120), source, masterName: '', day: today(), ahead: 0, name: name.trim(), userId: opts.userId, createdAt: new Date().toISOString() };
      all.push(t);
      await write(L_Q, all);
      r = { id: t.id, number: n, ahead: aheadOf(all, t) };
    }
  } else {
    const { data, error } = await supabase.rpc('queue_take', { p_branch: branch, p_service: service, p_name: name.trim(), p_note: note.trim().slice(0, 120), p_source: source });
    if (error) fail(error.message);
    r = data as { id: string; number: number; ahead: number };
  }
  if (opts.remember !== false) await write(L_MY, { id: r.id, day: today() });
  return r;
}

export async function fetchTicket(id: string): Promise<Ticket | null> {
  if (!supabase) {
    const all = await read<LT[]>(L_Q, []);
    const t = all.find((x) => x.id === id);
    return t ? { ...t, ahead: aheadOf(all, t) } : null;
  }
  const { data, error } = await supabase.rpc('queue_ticket', { p_id: id });
  if (error) fail(error.message);
  if (!data) return null;
  const d = data as Ticket & { calledAt: string | null };
  return { ...d, calledAt: d.calledAt ?? undefined, masterName: d.masterName ?? '', note: d.note ?? '', source: d.source ?? 'online' };
}

export async function cancelTicket(id: string): Promise<void> {
  await forgetMyTicket();
  if (!supabase) {
    const all = await read<LT[]>(L_Q, []);
    return write(L_Q, all.map((t) => (t.id === id && t.status === 'waiting' ? { ...t, status: 'cancelled' as const } : t)));
  }
  const { error } = await supabase.rpc('queue_cancel', { p_id: id });
  if (error) fail(error.message);
}

export async function fetchQueueBoard(branch: string): Promise<QBoard> {
  if (!supabase) {
    const l = (await localToday()).filter((t) => !branch || t.branch === branch);
    const item = (t: LT): QBoardItem => ({ number: t.number, service: t.service, note: t.note ?? '', source: t.source ?? 'online' });
    return {
      called: l
        .filter((t) => t.status === 'called' || t.status === 'serving')
        .sort((a, b) => (b.calledAt ?? '').localeCompare(a.calledAt ?? ''))
        .slice(0, 8)
        .map((t) => ({ ...item(t), masterName: t.masterName, calledAt: t.calledAt ?? '', status: t.status as 'called' | 'serving' })),
      waiting: l.filter((t) => t.status === 'waiting').length,
      next: l.filter((t) => t.status === 'waiting').sort((a, b) => a.number - b.number).slice(0, 12).map(item),
      done: l.filter((t) => t.status === 'done').length,
    };
  }
  const { data, error } = await supabase.rpc('queue_board', { p_branch: branch });
  if (error) fail(error.message);
  return data as QBoard;
}

// ---- Мастер ----
export async function callNext(branch: string, master: { id: string; name: string }): Promise<Called | null> {
  if (!supabase) {
    const all = await read<LT[]>(L_Q, []);
    const now = new Date().toISOString();
    for (const t of all) if (t.day === today() && t.branch === branch && (t.status === 'called' || t.status === 'serving') && t.masterId === master.id) t.status = 'done';
    const next = all.filter((t) => t.day === today() && t.branch === branch && t.status === 'waiting').sort((a, b) => a.number - b.number)[0];
    if (next) Object.assign(next, { status: 'called', calledAt: now, masterId: master.id, masterName: master.name });
    await write(L_Q, all);
    if (!next) return null;
    return { id: next.id, number: next.number, service: next.service, name: next.name, note: next.note ?? '', source: next.source ?? 'online', status: 'called', waiting: all.filter((t) => t.day === today() && t.branch === branch && t.status === 'waiting').length };
  }
  const { data, error } = await supabase.rpc('queue_call_next', { p_branch: branch });
  if (error) fail(error.message);
  return (data as Called | null) ?? null;
}
export async function setTicket(id: string, status: 'done' | 'skipped' | 'called' | 'serving'): Promise<void> {
  if (!supabase) {
    const all = await read<LT[]>(L_Q, []);
    return write(L_Q, all.map((t) => (t.id === id ? { ...t, status, calledAt: status === 'called' ? new Date().toISOString() : t.calledAt } : t)));
  }
  const { error } = await supabase.rpc('queue_set', { p_id: id, p_status: status });
  if (error) fail(error.message);
}
// Мастердин азыр чакырып турган номери
export async function myCalled(masterId: string): Promise<Called | null> {
  if (!supabase) {
    const t = (await localToday()).find((x) => (x.status === 'called' || x.status === 'serving') && x.masterId === masterId);
    return t ? { id: t.id, number: t.number, service: t.service, name: t.name, note: t.note ?? '', source: t.source ?? 'online', status: t.status, waiting: 0 } : null;
  }
  const { data } = await supabase.from('queue_tickets').select('id, number, service, name, note, source, status').eq('day', today()).in('status', ['called', 'serving']).eq('master_id', masterId).order('called_at', { ascending: false }).limit(1).maybeSingle();
  return data ? { ...(data as Omit<Called, 'waiting'>), waiting: 0 } : null;
}

// Мастер / админ: телефону жок кардарга офлайн номер
export async function addOffline(branch: string, service: QService, name: string, note: string): Promise<{ id: string; number: number }> {
  if (!supabase) {
    const r = await takeTicket(branch, service, name, note, { remember: false, source: 'offline' });
    return { id: r.id, number: r.number };
  }
  const { data, error } = await supabase.rpc('queue_add_offline', { p_branch: branch, p_service: service, p_name: name.trim(), p_note: note.trim().slice(0, 120) });
  if (error) fail(error.message);
  return data as { id: string; number: number };
}

// Браузерде кыска үн (номер чакырылганда)
export function beep() {
  try {
    const W = globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const Ctx = W.AudioContext ?? W.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.35].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = i ? 660 : 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.32);
    });
  } catch {
    // үн жок болсо эч нерсе
  }
}
