import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchRentRequests } from './rentRequests';
import { supabase } from './supabase';
import { localBalanceOf, localWalletAdd } from './wallet';

// Ижара велосипеддерин точкада ремонттоо (QR скандап): запчасть, кызмат, мастер, ким төлөйт — өзүнчө эсеп жана тарых

export type RepairLine = { name: string; price: number; qty?: number };
export type RepairPayer = 'renter' | 'owner';
export type RepairPayMethod = 'cash' | 'mbank' | 'odengi' | 'bank';
export const REPAIR_PAY_METHODS: { id: RepairPayMethod; label: string }[] = [
  { id: 'cash', label: 'Накталай' },
  { id: 'mbank', label: 'MBank' },
  { id: 'odengi', label: 'O!Деньги' },
  { id: 'bank', label: 'Башка банк' },
];
export const payMethodLabel = (m?: string) => REPAIR_PAY_METHODS.find((x) => x.id === m)?.label ?? '';

export type BikeRepair = {
  id: string;
  createdAt: string;
  bikeId: string;
  bikeName: string;
  branch: string;
  master: string;
  parts: RepairLine[];
  services: RepairLine[];
  total: number;
  payer: RepairPayer;
  rentalId?: string;
  userId?: string;
  renterName: string;
  paidNow: number;
  paidMethod: RepairPayMethod | '';
  debtAdded: number;
  note: string;
  staff: string;
};

export type RepairInput = {
  bikeId: string;
  bikeName: string;
  branch: string;
  master: string;
  parts: RepairLine[];
  services: RepairLine[];
  payer: RepairPayer;
  paidNow: number;
  paidMethod: RepairPayMethod | '';
  note: string;
};
export type RepairResult = { id: string; total: number; paid: number; debt: number; balance: number | null };

export const lineSum = (l: RepairLine) => Math.max(0, l.price) * Math.max(1, l.qty ?? 1);
export const repairTotal = (parts: RepairLine[], services: RepairLine[]) => parts.reduce((s, l) => s + lineSum(l), 0) + services.reduce((s, l) => s + Math.max(0, l.price), 0);

// "1500 сомдон" → 1500
export const priceNum = (s: string) => Number((s.match(/\d[\d\s]*/)?.[0] ?? '').replace(/\s/g, '')) || 0;

type Row = {
  id: string;
  created_at: string;
  bike_id: string;
  bike_name: string;
  branch: string;
  master: string;
  parts: RepairLine[] | null;
  services: RepairLine[] | null;
  total: number;
  payer: RepairPayer;
  rental_id: string | null;
  user_id: string | null;
  renter_name: string;
  paid_now: number;
  paid_method: string;
  debt_added: number;
  note: string;
  staff: string;
};
const fromRow = (r: Row): BikeRepair => ({
  id: r.id,
  createdAt: r.created_at,
  bikeId: r.bike_id,
  bikeName: r.bike_name,
  branch: r.branch,
  master: r.master,
  parts: r.parts ?? [],
  services: r.services ?? [],
  total: r.total,
  payer: r.payer,
  rentalId: r.rental_id ?? undefined,
  userId: r.user_id ?? undefined,
  renterName: r.renter_name ?? '',
  paidNow: r.paid_now ?? 0,
  paidMethod: (r.paid_method ?? '') as RepairPayMethod | '',
  debtAdded: r.debt_added ?? 0,
  note: r.note ?? '',
  staff: r.staff ?? '',
});

const LOCAL = 'jorgo.local.bikeRepairs';
const readLocal = async (): Promise<BikeRepair[]> => {
  try {
    const v = await AsyncStorage.getItem(LOCAL);
    return v ? (JSON.parse(v) as BikeRepair[]) : [];
  } catch {
    return [];
  }
};

export async function addBikeRepair(d: RepairInput): Promise<RepairResult> {
  const clean = (l: RepairLine[]) => l.filter((x) => x.name.trim()).map((x) => ({ name: x.name.trim(), price: Math.max(0, Math.round(x.price) || 0), qty: Math.max(1, x.qty ?? 1) }));
  const parts = clean(d.parts);
  const services = clean(d.services).map(({ name, price }) => ({ name, price }));
  if (!supabase) {
    const total = repairTotal(parts, services);
    const rent = d.payer === 'renter' ? (await fetchRentRequests()).find((r) => r.bikeId === d.bikeId && r.status === 'active') : undefined;
    if (d.payer === 'renter' && !rent) throw new Error('no active renter');
    const paid = d.payer === 'renter' ? Math.min(total, Math.max(0, d.paidNow)) : 0;
    const debt = d.payer === 'renter' ? total - paid : 0;
    let balance: number | null = null;
    if (rent?.userId) {
      await localWalletAdd(rent.userId, -total, 'repair', `Ремонт: ${d.bikeName} · ${d.branch}`);
      if (paid > 0) await localWalletAdd(rent.userId, paid, 'topup', `Ремонт төлөндү · ${d.branch}`);
      balance = await localBalanceOf(rent.userId);
    }
    const rec: BikeRepair = {
      id: String(Date.now()),
      createdAt: new Date().toISOString(),
      bikeId: d.bikeId,
      bikeName: d.bikeName,
      branch: d.branch,
      master: d.master.trim(),
      parts,
      services,
      total,
      payer: d.payer,
      rentalId: rent?.id,
      userId: rent?.userId,
      renterName: rent?.name ?? '',
      paidNow: paid,
      paidMethod: paid > 0 ? d.paidMethod : '',
      debtAdded: debt,
      note: d.note.trim(),
      staff: 'Демо админ',
    };
    await AsyncStorage.setItem(LOCAL, JSON.stringify([rec, ...(await readLocal())])).catch(() => {});
    return { id: rec.id, total, paid, debt, balance };
  }
  const { data, error } = await supabase.rpc('admin_bike_repair_add', {
    p: {
      bike_id: d.bikeId,
      bike_name: d.bikeName,
      branch: d.branch,
      master: d.master.trim(),
      parts,
      services,
      payer: d.payer,
      paid_now: d.payer === 'renter' ? d.paidNow : 0,
      paid_method: d.paidMethod,
      note: d.note.trim(),
    },
  });
  if (error) throw error;
  const o = (data ?? {}) as { id?: string; total?: number; paid?: number; debt?: number; balance?: number | null };
  return { id: o.id ?? '', total: o.total ?? 0, paid: o.paid ?? 0, debt: o.debt ?? 0, balance: o.balance ?? null };
}

// Тарых: бир велосипеддики же баары (мөөнөт боюнча). Точка — өз точкасыныкын гана көрөт (RLS).
export async function fetchBikeRepairs(opts: { bikeId?: string; since?: string } = {}): Promise<BikeRepair[]> {
  if (!supabase) {
    return (await readLocal()).filter((r) => (!opts.bikeId || r.bikeId === opts.bikeId) && (!opts.since || r.createdAt >= opts.since));
  }
  let q = supabase.from('bike_repairs').select('*').order('created_at', { ascending: false }).limit(500);
  if (opts.bikeId) q = q.eq('bike_id', opts.bikeId);
  if (opts.since) q = q.gte('created_at', opts.since);
  const { data, error } = await q;
  if (error) throw error;
  return (data as Row[]).map(fromRow);
}
