import AsyncStorage from '@react-native-async-storage/async-storage';
import { bishkekDay } from './masterWork';
import { supabase } from './supabase';

// 053: электрондук кезек. Номер ар бир точкада күн сайын 101'ден башталат.
// 20:00дө кезек жабылат: күтүп жаткандар эртеңкиге ошол эле номери менен жылат.
export type QService = 'repair' | 'parts' | 'rent' | 'other';
export type QStatus = 'waiting' | 'called' | 'serving' | 'hold' | 'ready' | 'done' | 'left' | 'skipped' | 'cancelled';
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

export type Ticket = {
  id: string;
  number: number;
  branch: string;
  status: QStatus;
  service: QService;
  note: string;
  source: QSource;
  masterName: string;
  calledAt?: string;
  day: string;
  movedFrom?: string | null;
  today?: string;
  closed?: boolean;
  closeHour?: number;
  readyAt?: string | null;
  freeUntil?: string | null;
  fee?: number;
  perDay?: number;
  storageFee?: number;
  ahead: number;
};
export type QBoardItem = { number: number; service: QService; note: string; source: QSource };
export type QBoard = { called: (QBoardItem & { masterName: string; calledAt: string; status: 'called' | 'serving' | 'hold' })[]; waiting: number; next: QBoardItem[]; done: number; left?: number; ready?: number[]; closed: boolean; closeHour: number };
export type Called = { id: string; number: number; service: QService; name: string; note: string; source: QSource; status: QStatus; phone: string; calledAt?: string };
export const MAX_ACTIVE = 3;
export const ACTIVE: QStatus[] = ['called', 'serving', 'hold'];
const isOpen = (s: QStatus) => s === 'waiting' || s === 'ready' || ACTIVE.includes(s);
export const isOpenTicket = isOpen;

type LT = Ticket & { name: string; phone: string; leftReason?: string; doneAt?: string; userId?: string; masterId?: string; createdAt: string };
const L_Q = 'jorgo.local.queue';
const L_MY = 'jorgo.queue.my';
const CLOSE_HOUR = 20;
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
  if (/queue_full/.test(m)) throw new Error('Кезек толду.');
  if (/bad_phone/.test(m)) throw new Error('Телефон номери толук эмес.');
  if (/max_active/.test(m)) throw new Error(`Сизде ${MAX_ACTIVE} кардар турат. Бирөөсүн бүтүрүңүз.`);
  if (/queue_closed/.test(m)) throw new Error(`${CLOSE_HOUR}:00дөн кийин кезек жабык (уборка). Эртең эртең менен чакырыңыз.`);
  if (/forbidden/.test(m)) throw new Error('Бул номер сиздики эмес же укук жок.');
  throw new Error(/queue_|function|schema cache/.test(m) ? 'SQL иштетиле элек (053_queue.sql)' : m);
};
export const cleanPhone = (p: string) => p.replace(/[^0-9+]/g, '').slice(0, 20);
export const phoneOk = (p: string) => cleanPhone(p).replace(/\D/g, '').length >= 9;

// ---- Демо (Supabase жок): сервердеги эрежелердин көчүрмөсү ----
const addDay = (d: string, n: number) => {
  const x = new Date(d + 'T00:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const localHour = async () => {
  const t = await read<number>('jorgo.queue.testHour', -1);
  return t >= 0 ? t : (new Date().getUTCHours() + 6) % 24;
};
const localClosed = async () => (await localHour()) >= CLOSE_HOUR;
// Бишкек убактысы менен 20:00дөн кийинби (көрсөтүү үчүн)
export const queueClosedNow = () => (new Date().getUTCHours() + 6) % 24 >= CLOSE_HOUR;
const qDay = async () => addDay(bishkekDay(), (await localClosed()) ? 1 : 0);
async function localAll(): Promise<LT[]> {
  const all = await read<LT[]>(L_Q, []);
  const d = await qDay();
  let changed = false;
  for (const t of all.filter((x) => x.status === 'waiting' && x.day < d).sort((a, b) => a.day.localeCompare(b.day) || a.number - b.number)) {
    let n = t.number;
    if (all.some((x) => x !== t && x.branch === t.branch && x.day === d && x.number === n)) n = Math.max(100, ...all.filter((x) => x.branch === t.branch && x.day === d).map((x) => x.number)) + 1;
    Object.assign(t, { movedFrom: t.movedFrom ?? t.day, day: d, number: n });
    changed = true;
  }
  if (changed) await write(L_Q, all);
  return all;
}
const aheadOf = (list: LT[], t: LT) => list.filter((x) => x.branch === t.branch && x.day === t.day && x.status === 'waiting' && x.number < t.number).length;
const newLocal = async (all: LT[], branch: string, service: QService, name: string, note: string, phone: string, source: QSource, userId?: string): Promise<LT> => {
  const d = await qDay();
  const n = Math.max(100, ...all.filter((t) => t.day === d && t.branch === branch).map((t) => t.number)) + 1;
  const t: LT = { id: 'q' + Date.now() + Math.floor(Math.random() * 1000), number: n, branch, status: 'waiting', service, note: note.trim().slice(0, 120), source, masterName: '', day: d, ahead: 0, name: name.trim(), phone: cleanPhone(phone), userId, createdAt: new Date().toISOString() };
  all.push(t);
  await write(L_Q, all);
  return t;
};
const toCalled = (t: LT): Called => ({ id: t.id, number: t.number, service: t.service, name: t.name, note: t.note ?? '', source: t.source ?? 'online', status: t.status, phone: t.phone ?? '', calledAt: t.calledAt });

// Бул түзмөктө алынган номер (колдонмо жана башкы бет үчүн)
export async function myTicketId(): Promise<string | null> {
  const v = await read<{ id: string } | null>(L_MY, null);
  return v?.id ?? null;
}
export const forgetMyTicket = () => AsyncStorage.removeItem(L_MY).catch(() => {});

export async function takeTicket(
  branch: string,
  service: QService,
  name: string,
  note: string,
  phone: string,
  opts: { remember?: boolean; userId?: string; source?: QSource } = {},
): Promise<{ id: string; number: number; ahead: number; day: string }> {
  const source: QSource = opts.source ?? 'online';
  if (phone && !phoneOk(phone)) throw new Error('Телефон номери толук эмес.');
  let r: { id: string; number: number; ahead: number; day: string };
  if (!supabase) {
    const all = await localAll();
    const mine = opts.userId ? all.find((t) => t.userId === opts.userId && t.branch === branch && t.status !== 'ready' && isOpen(t.status)) : undefined;
    const t = mine ?? (await newLocal(all, branch, service, name, note, phone, source, opts.userId));
    r = { id: t.id, number: t.number, ahead: aheadOf(all, t), day: t.day };
  } else {
    const { data, error } = await supabase.rpc('queue_take', { p_branch: branch, p_service: service, p_name: name.trim(), p_note: note.trim().slice(0, 120), p_source: source, p_phone: cleanPhone(phone) });
    if (error) fail(error.message);
    r = data as typeof r;
  }
  if (opts.remember !== false) await write(L_MY, { id: r.id });
  return r;
}

export async function fetchTicket(id: string): Promise<Ticket | null> {
  if (!supabase) {
    const all = await localAll();
    const t = all.find((x) => x.id === id);
    const cfg = await getStorageCfg();
    return t ? { ...t, ahead: aheadOf(all, t), today: bishkekDay(), closed: await localClosed(), closeHour: CLOSE_HOUR, ...storageInfo(t.readyAt, cfg) } : null;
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
    const all = await localAll();
    return write(L_Q, all.map((t) => (t.id === id && t.status === 'waiting' ? { ...t, status: 'cancelled' as const } : t)));
  }
  const { error } = await supabase.rpc('queue_cancel', { p_id: id });
  if (error) fail(error.message);
}

export async function fetchQueueBoard(branch: string): Promise<QBoard> {
  if (!supabase) {
    const d = await qDay();
    const l = (await localAll()).filter((t) => !branch || t.branch === branch);
    const item = (t: LT): QBoardItem => ({ number: t.number, service: t.service, note: t.note ?? '', source: t.source ?? 'online' });
    return {
      called: l
        .filter((t) => ACTIVE.includes(t.status))
        .sort((a, b) => (b.calledAt ?? '').localeCompare(a.calledAt ?? ''))
        .slice(0, 9)
        .map((t) => ({ ...item(t), masterName: t.masterName, calledAt: t.calledAt ?? '', status: t.status as 'called' | 'serving' | 'hold' })),
      waiting: l.filter((t) => t.status === 'waiting' && t.day === d).length,
      next: l.filter((t) => t.status === 'waiting' && t.day === d).sort((a, b) => a.number - b.number).slice(0, 12).map(item),
      done: l.filter((t) => t.status === 'done' && t.day === bishkekDay()).length,
      left: l.filter((t) => t.status === 'left' && t.day === bishkekDay()).length,
      ready: l.filter((t) => t.status === 'ready').map((t) => t.number).sort((a, b) => a - b).slice(0, 20),
      closed: await localClosed(),
      closeHour: CLOSE_HOUR,
    };
  }
  const { data, error } = await supabase.rpc('queue_board', { p_branch: branch });
  if (error) fail(error.message);
  return data as QBoard;
}

// ---- Мастер ----
export async function callNext(branch: string, master: { id: string; name: string }): Promise<{ id: string; number: number } | null> {
  if (!supabase) {
    if (await localClosed()) fail('queue_closed');
    const all = await localAll();
    if (all.filter((t) => t.masterId === master.id && ACTIVE.includes(t.status)).length >= MAX_ACTIVE) fail('max_active');
    const d = await qDay();
    const next = all.filter((t) => t.day === d && t.branch === branch && t.status === 'waiting').sort((a, b) => a.number - b.number)[0];
    if (!next) return null;
    Object.assign(next, { status: 'called', calledAt: new Date().toISOString(), masterId: master.id, masterName: master.name });
    await write(L_Q, all);
    return { id: next.id, number: next.number };
  }
  const { data, error } = await supabase.rpc('queue_call_next', { p_branch: branch });
  if (error) fail(error.message);
  return (data as { id: string; number: number } | null) ?? null;
}
export type QSet = 'done' | 'skipped' | 'called' | 'serving' | 'hold' | 'ready';
export async function setTicket(id: string, status: QSet): Promise<void> {
  if (!supabase) {
    const all = await localAll();
    const now = new Date().toISOString();
    return write(L_Q, all.map((t) => (t.id === id ? { ...t, status, calledAt: status === 'called' ? now : t.calledAt, readyAt: status === 'ready' ? now : t.readyAt } : t)));
  }
  const { error } = await supabase.rpc('queue_set', { p_id: id, p_status: status });
  if (error) fail(error.message);
}
// Мастердин колундагы кардарлар (3кө чейин)
export async function myActive(masterId: string): Promise<Called[]> {
  if (!supabase) {
    return (await localAll())
      .filter((x) => ACTIVE.includes(x.status) && x.masterId === masterId)
      .sort((a, b) => (a.calledAt ?? '').localeCompare(b.calledAt ?? ''))
      .map(toCalled);
  }
  const { data } = await supabase
    .from('queue_tickets')
    .select('id, number, service, name, note, source, status, phone, calledAt:called_at')
    .in('status', ACTIVE)
    .eq('master_id', masterId)
    .order('called_at', { ascending: true })
    .limit(MAX_ACTIVE + 2);
  return (data ?? []) as Called[];
}

// ---- Оңдоо даяр: 7 күн акысыз сактоо, андан кийин күнүнө акы ----
export type StorageCfg = { freeDays: number; perDay: number };
export const DEFAULT_STORAGE: StorageCfg = { freeDays: 7, perDay: 100 };
const normStorage = (c?: Partial<StorageCfg> | null): StorageCfg => ({
  freeDays: Math.min(60, Math.max(1, Math.round(Number(c?.freeDays) || DEFAULT_STORAGE.freeDays))),
  perDay: Math.min(100000, Math.max(0, Math.round(Number(c?.perDay ?? DEFAULT_STORAGE.perDay)))),
});
export async function getStorageCfg(): Promise<StorageCfg> {
  if (!supabase) return normStorage(await read<StorageCfg | null>('jorgo.local.queueStorage', null));
  const { data } = await supabase.from('settings').select('value').eq('key', 'queueStorage').maybeSingle();
  return normStorage(data?.value as StorageCfg | null);
}
export async function saveStorageCfg(c: StorageCfg): Promise<void> {
  const v = normStorage(c);
  if (!supabase) return write('jorgo.local.queueStorage', v);
  const { error } = await supabase.from('settings').upsert({ key: 'queueStorage', value: v });
  if (error) throw error;
}
const DAY = 86400000;
function storageInfo(readyAt: string | null | undefined, cfg: StorageCfg) {
  if (!readyAt) return { readyAt: null, freeUntil: null, fee: 0, perDay: cfg.perDay };
  const days = Math.floor((Date.now() - Date.parse(readyAt)) / DAY);
  return { readyAt, freeUntil: new Date(Date.parse(readyAt) + cfg.freeDays * DAY).toISOString(), fee: Math.max(0, days - cfg.freeDays) * cfg.perDay, perDay: cfg.perDay };
}
export type ReadyRow = { id: string; number: number; branch: string; service: QService; note: string; name: string; phone: string; masterName: string; readyAt: string; freeUntil: string; fee: number };
export async function fetchReadyList(branch: string): Promise<ReadyRow[]> {
  if (!supabase) {
    const cfg = await getStorageCfg();
    return (await localAll())
      .filter((t) => t.status === 'ready' && (!branch || t.branch === branch))
      .sort((a, b) => (a.readyAt ?? '').localeCompare(b.readyAt ?? ''))
      .map((t) => {
        const s = storageInfo(t.readyAt, cfg);
        return { id: t.id, number: t.number, branch: t.branch, service: t.service, note: t.note ?? '', name: t.name, phone: t.phone ?? '', masterName: t.masterName, readyAt: s.readyAt ?? '', freeUntil: s.freeUntil ?? '', fee: s.fee };
      });
  }
  const { data, error } = await supabase.rpc('queue_ready_list', { p_branch: branch });
  if (error) fail(error.message);
  return (data ?? []) as ReadyRow[];
}
// Кардар алып кетти → акы кайтарылат (Jorgo кассасына)
export async function pickup(id: string): Promise<number> {
  if (!supabase) {
    const all = await localAll();
    const t = all.find((x) => x.id === id && x.status === 'ready');
    if (!t) fail('bad_status');
    const fee = storageInfo(t!.readyAt, await getStorageCfg()).fee;
    Object.assign(t!, { status: 'done', storageFee: fee, doneAt: new Date().toISOString() });
    await write(L_Q, all);
    return fee;
  }
  const { data, error } = await supabase.rpc('queue_pickup', { p_id: id });
  if (error) fail(error.message);
  return (data as number) ?? 0;
}
export const shortDate = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(Date.parse(iso) + 6 * 3600000);
  return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

// Кардар оңдотпой алып кетти
export const LEFT_REASONS = ['Кымбат болду', 'Запчасть жок', 'Ойлонуп көрөт', 'Көп убакыт кетет', 'Башка жерде жасатат'];
export async function markLeft(id: string, reason: string): Promise<void> {
  if (!supabase) {
    const all = await localAll();
    return write(L_Q, all.map((t) => (t.id === id && ACTIVE.includes(t.status) ? { ...t, status: 'left' as const, leftReason: reason.trim().slice(0, 120), doneAt: new Date().toISOString() } : t)));
  }
  const { error } = await supabase.rpc('queue_left', { p_id: id, p_reason: reason.trim().slice(0, 120) });
  if (error) fail(error.message);
}
export type LeftRow = { id: string; number: number; service: QService; note: string; leftReason: string; phone: string; name: string; doneAt: string };
// Бүгүн оңдотпой кеткендер (мастер/админ)
export async function fetchLeftToday(branch: string): Promise<LeftRow[]> {
  if (!supabase) {
    return (await localAll())
      .filter((t) => t.status === 'left' && t.branch === branch && t.day === bishkekDay())
      .map((t) => ({ id: t.id, number: t.number, service: t.service, note: t.note ?? '', leftReason: t.leftReason ?? '', phone: t.phone ?? '', name: t.name, doneAt: t.doneAt ?? '' }));
  }
  const { data } = await supabase
    .from('queue_tickets')
    .select('id, number, service, note, leftReason:left_reason, phone, name, doneAt:done_at')
    .eq('branch', branch)
    .eq('status', 'left')
    .eq('day', bishkekDay())
    .order('done_at', { ascending: false });
  return (data ?? []) as LeftRow[];
}

// Мастер / админ: телефону жок же чалган кардарга офлайн номер
export async function addOffline(branch: string, service: QService, name: string, note: string, phone: string): Promise<{ id: string; number: number; day: string }> {
  if (!supabase) {
    const r = await takeTicket(branch, service, name, note, phone, { remember: false, source: 'offline' });
    return { id: r.id, number: r.number, day: r.day };
  }
  if (phone && !phoneOk(phone)) throw new Error('Телефон номери толук эмес.');
  const { data, error } = await supabase.rpc('queue_add_offline', { p_branch: branch, p_service: service, p_name: name.trim(), p_note: note.trim().slice(0, 120), p_phone: cleanPhone(phone) });
  if (error) fail(error.message);
  return data as { id: string; number: number; day: string };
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
