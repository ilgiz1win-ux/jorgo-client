import AsyncStorage from '@react-native-async-storage/async-storage';
import { DOCS_BUCKET } from './account';
import { base64ToBytes, shrinkOnWeb } from './catalogApi';
import type { PickedMedia } from './listings';
import { bishkekDay } from './masterWork';
import { supabase } from './supabase';

// 051: мастердин күндүк иш отчету — ижарадан башка иштер, төлөм кайда түштү, чектин сүрөтү.
// Чек / иштин сүрөтү жабык «documents» папкасында: мастер өзү жана админ гана көрөт.

export type JobKind = 'repair' | 'parts' | 'outcall' | 'other';
export type JobMethod = 'cash' | 'mbank' | 'odengi' | 'bank' | 'card' | 'unpaid';
export type JobPaidTo = 'jorgo' | 'master';
export type JobStatus = 'new' | 'checked' | 'problem';
export type MasterJob = {
  id: string;
  createdAt: string;
  day: string;
  masterId: string;
  kind: JobKind;
  title: string;
  customer: string;
  servicesSum: number;
  partsSum: number;
  method: JobMethod;
  paidTo: JobPaidTo;
  receipt: string;
  photo: string;
  note: string;
  status: JobStatus;
  adminNote: string;
};
export type JobInput = Pick<MasterJob, 'kind' | 'title' | 'customer' | 'servicesSum' | 'partsSum' | 'method' | 'paidTo' | 'receipt' | 'photo' | 'note'>;

export const JOB_KINDS: { id: JobKind; label: string; icon: string }[] = [
  { id: 'repair', label: 'Кардардын велосипедин оңдоо', icon: '🔧' },
  { id: 'parts', label: 'Запчасть сатуу', icon: '⚙️' },
  { id: 'outcall', label: 'Выезд', icon: '🚗' },
  { id: 'other', label: 'Башка иш', icon: '📋' },
];
export const JOB_METHODS: { id: JobMethod; label: string }[] = [
  { id: 'cash', label: 'Накталай' },
  { id: 'mbank', label: 'MBank' },
  { id: 'odengi', label: 'O!Деньги' },
  { id: 'bank', label: 'Башка банк' },
  { id: 'card', label: 'Карта (терминал)' },
  { id: 'unpaid', label: 'Төлөнгөн жок' },
];
export const kindOf = (k: JobKind) => JOB_KINDS.find((x) => x.id === k) ?? JOB_KINDS[3];
export const methodLabel = (m: JobMethod) => JOB_METHODS.find((x) => x.id === m)?.label ?? m;
export const jobSum = (j: Pick<MasterJob, 'servicesSum' | 'partsSum'>) => j.servicesSum + j.partsSum;
// Накталай эмес төлөмдө чек милдеттүү
export const needsReceipt = (m: JobMethod) => m !== 'cash' && m !== 'unpaid';

const L_JOBS = 'jorgo.local.masterJobs';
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
  if (/receipt_required/.test(m)) throw new Error('Чектин сүрөтүн тартыңыз.');
  if (/too_many/.test(m)) throw new Error('Бүгүнкү жазуулар өтө көп.');
  if (/master only/.test(m)) throw new Error('Бул мастерлер үчүн.');
  throw new Error(/master_job|function|schema cache/.test(m) ? 'SQL иштетиле элек (051_master_jobs.sql)' : m);
};

type Row = { id: string; created_at: string; day: string; master_id: string; kind: JobKind; title: string; customer: string; services_sum: number; parts_sum: number; pay_method: JobMethod; paid_to: JobPaidTo; receipt: string; photo: string; note: string; status: JobStatus; admin_note: string };
const fromRow = (r: Row): MasterJob => ({ id: r.id, createdAt: r.created_at, day: r.day, masterId: r.master_id, kind: r.kind, title: r.title, customer: r.customer ?? '', servicesSum: r.services_sum, partsSum: r.parts_sum, method: r.pay_method, paidTo: r.paid_to, receipt: r.receipt ?? '', photo: r.photo ?? '', note: r.note ?? '', status: r.status, adminNote: r.admin_note ?? '' });

export async function fetchJobs(sinceDay: string, masterId?: string): Promise<MasterJob[]> {
  if (!supabase) return (await read<MasterJob[]>(L_JOBS, [])).filter((j) => j.day >= sinceDay && (!masterId || j.masterId === masterId));
  let q = supabase.from('master_jobs').select('*').gte('day', sinceDay).order('created_at', { ascending: false }).limit(1000);
  if (masterId) q = q.eq('master_id', masterId);
  const { data, error } = await q;
  if (error) return [];
  return (data as Row[]).map(fromRow);
}

// Сүрөттү жабык папкага жүктөө; кайтарат: жол (демодо data: URL)
export async function uploadJobPhoto(m: PickedMedia, prefix: 'receipt' | 'job'): Promise<string> {
  if (!m.base64) throw new Error('photo');
  const { base64, mimeType } = await shrinkOnWeb(m.base64, m.mime);
  if (!supabase) return `data:${mimeType};base64,${base64}`;
  const { data } = await supabase.auth.getUser();
  const uid = data.user?.id;
  if (!uid) throw new Error('login');
  const path = `${uid}/${prefix}-${Date.now()}.${mimeType.includes('png') ? 'png' : 'jpg'}`;
  const { error } = await supabase.storage.from(DOCS_BUCKET).upload(path, base64ToBytes(base64), { contentType: mimeType });
  if (error) throw error;
  return path;
}

export async function addJob(masterId: string, j: JobInput): Promise<void> {
  if (needsReceipt(j.method) && jobSum(j) > 0 && !j.receipt) throw new Error('Чектин сүрөтүн тартыңыз.');
  if (!supabase) {
    const l = await read<MasterJob[]>(L_JOBS, []);
    l.unshift({ ...j, paidTo: j.method === 'unpaid' ? 'jorgo' : j.paidTo, id: String(Date.now()), createdAt: new Date().toISOString(), day: bishkekDay(), masterId, status: 'new', adminNote: '' });
    return write(L_JOBS, l);
  }
  const { error } = await supabase.rpc('master_job_add', {
    p_kind: j.kind,
    p_title: j.title.trim(),
    p_customer: j.customer.trim(),
    p_services: j.servicesSum,
    p_parts: j.partsSum,
    p_method: j.method,
    p_paid_to: j.paidTo,
    p_receipt: j.receipt,
    p_photo: j.photo,
    p_note: j.note.trim(),
  });
  if (error) fail(error.message);
}
export async function deleteJob(id: string): Promise<void> {
  if (!supabase) return write(L_JOBS, (await read<MasterJob[]>(L_JOBS, [])).filter((j) => j.id !== id));
  const { error } = await supabase.rpc('master_job_delete', { p_id: id });
  if (error) fail(error.message);
}
// Админ: «Текшерилди ✅» / «Маселе бар»
export async function checkJob(id: string, ok: boolean, note = ''): Promise<void> {
  if (!supabase) {
    const l = await read<MasterJob[]>(L_JOBS, []);
    return write(L_JOBS, l.map((j) => (j.id === id ? { ...j, status: ok ? ('checked' as const) : ('problem' as const), adminNote: note.trim() } : j)));
  }
  const { error } = await supabase.rpc('master_job_check', { p_id: id, p_ok: ok, p_note: note.trim() });
  if (error) fail(error.message);
}

// Күндүн жыйынтыгы: төлөм жолу боюнча жана акча кимде
export type DaySum = { count: number; total: number; services: number; parts: number; byMethod: Partial<Record<JobMethod, number>>; atMaster: number; noReceipt: number };
export function daySum(list: MasterJob[]): DaySum {
  const s: DaySum = { count: 0, total: 0, services: 0, parts: 0, byMethod: {}, atMaster: 0, noReceipt: 0 };
  for (const j of list) {
    const t = jobSum(j);
    s.count += 1;
    s.total += t;
    s.services += j.servicesSum;
    s.parts += j.partsSum;
    s.byMethod[j.method] = (s.byMethod[j.method] ?? 0) + t;
    if (j.paidTo === 'master' && j.method !== 'unpaid') s.atMaster += t;
    if (!j.receipt && j.method !== 'unpaid') s.noReceipt += 1;
  }
  return s;
}
