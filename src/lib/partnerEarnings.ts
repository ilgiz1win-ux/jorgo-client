import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchAllListings, fetchMyListings, Listing } from './listings';
import { L_COMMISSION, L_EARN, LocalEarning, localBillAll } from './rentPickup';
import { supabase } from './supabase';

// Партнердун эсеби: кайсы велосипед канча күн иштеди, канча тапты, жума / ай боюнча, Jorgo'дон төлөмдөр (041_partner_earnings.sql)

export type BikeStat = { listingId: string; title: string; status: string; price: number; period?: string; days: number; gross: number; net: number; monthDays: number; monthGross: number; monthNet: number; renting: boolean };
export type PeriodStat = { start: string; days: number; gross: number; commission: number; net: number };
export type Payout = { id: string; createdAt: string; amount: number; periodFrom?: string; periodTo?: string; screenshot?: string; note: string };
export type PartnerReport = { commission: number; bikes: BikeStat[]; weeks: PeriodStat[]; months: PeriodStat[]; totalNet: number; totalPaid: number; payouts: Payout[] };
export type PartnerRow = { ownerId: string; name: string; phone: string; bikes: number; renting: number; totalNet: number; totalPaid: number; weekNet: number };

const L_PAY = 'jorgo.local.partnerPayouts';
const read = async <T,>(k: string, d: T): Promise<T> => {
  try {
    const v = await AsyncStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => AsyncStorage.setItem(k, JSON.stringify(v)).catch(() => {});

// ---------- Jorgo'нун үлүшү, % ----------
export async function getCommission(): Promise<number> {
  if (!supabase) return read<number>(L_COMMISSION, 20);
  const { data } = await supabase.from('settings').select('value').eq('key', 'partner').maybeSingle();
  const v = Number((data?.value as { commission?: number } | null)?.commission);
  return Number.isFinite(v) ? v : 20;
}
export async function saveCommission(pct: number): Promise<void> {
  const v = Math.max(0, Math.min(100, Math.round(pct)));
  if (!supabase) return write(L_COMMISSION, v);
  const { error } = await supabase.from('settings').upsert({ key: 'partner', value: { commission: v } });
  if (error) throw error;
}

// Дүйшөмбүдөн башталган жума / айдын 1-күнү
const weekStart = (d: string) => {
  const x = new Date(d + 'T00:00:00Z');
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
};
const monthStart = (d: string) => d.slice(0, 8) + '01';

function group(list: LocalEarning[], key: (d: string) => string): PeriodStat[] {
  const m = new Map<string, PeriodStat>();
  for (const e of list) {
    const k = key(e.day);
    const g = m.get(k) ?? { start: k, days: 0, gross: 0, commission: 0, net: 0 };
    g.days += 1;
    g.gross += e.gross;
    g.commission += e.commission;
    g.net += e.net;
    m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.start.localeCompare(a.start)).slice(0, 12);
}

// ---------- Отчет: партнердун өзү (ownerId жок) же админ (ownerId менен) ----------
export async function fetchPartnerReport(ownerId: string): Promise<PartnerReport> {
  if (!supabase) {
    await localBillAll();
    const earn = (await read<LocalEarning[]>(L_EARN, [])).filter((e) => e.ownerId === ownerId);
    const listings: Listing[] = (await fetchMyListings(ownerId)).filter((l) => l.kind === 'rent');
    const books = await read<{ listingId: string; status: string }[]>('jorgo.local.listingBookings', []);
    const m = monthStart(new Date().toISOString().slice(0, 10));
    const bikes = listings.map((l) => {
      const e = earn.filter((x) => x.listingId === l.id);
      const em = e.filter((x) => x.day >= m);
      return {
        listingId: l.id, title: l.title, status: l.status, price: l.price, period: l.period,
        days: e.length, gross: e.reduce((s, x) => s + x.gross, 0), net: e.reduce((s, x) => s + x.net, 0),
        monthDays: em.length, monthGross: em.reduce((s, x) => s + x.gross, 0), monthNet: em.reduce((s, x) => s + x.net, 0),
        renting: books.some((b) => b.listingId === l.id && b.status === 'taken'),
      };
    });
    const payouts = (await read<(Payout & { ownerId: string })[]>(L_PAY, [])).filter((p) => p.ownerId === ownerId);
    return {
      commission: await getCommission(), bikes, weeks: group(earn, weekStart), months: group(earn, monthStart),
      totalNet: earn.reduce((s, x) => s + x.net, 0), totalPaid: payouts.reduce((s, x) => s + x.amount, 0), payouts,
    };
  }
  const { data, error } = await supabase.rpc('partner_report', { p_owner: ownerId });
  if (error) throw error;
  type P = { week?: string; month?: string; days: number; gross: number; commission: number; net: number };
  const r = data as {
    commission: number; total_net: number; total_paid: number;
    bikes: { listing_id: string; title: string; status: string; price: number; period?: string; days: number; gross: number; net: number; month_days: number; month_gross: number; month_net: number; renting: boolean }[];
    weeks: P[]; months: P[];
    payouts: { id: string; created_at: string; amount: number; period_from?: string; period_to?: string; screenshot?: string; note: string }[];
  };
  const per = (x: P): PeriodStat => ({ start: (x.week ?? x.month ?? '').slice(0, 10), days: Number(x.days), gross: Number(x.gross), commission: Number(x.commission), net: Number(x.net) });
  return {
    commission: r.commission,
    bikes: r.bikes.map((b) => ({ listingId: b.listing_id, title: b.title, status: b.status, price: b.price, period: b.period, days: Number(b.days), gross: Number(b.gross), net: Number(b.net), monthDays: Number(b.month_days), monthGross: Number(b.month_gross), monthNet: Number(b.month_net), renting: b.renting })),
    weeks: r.weeks.map(per),
    months: r.months.map(per),
    totalNet: Number(r.total_net),
    totalPaid: Number(r.total_paid),
    payouts: r.payouts.map((p) => ({ id: p.id, createdAt: p.created_at, amount: p.amount, periodFrom: p.period_from ?? undefined, periodTo: p.period_to ?? undefined, screenshot: p.screenshot ?? undefined, note: p.note ?? '' })),
  };
}

// ---------- Админ ----------
export async function fetchPartners(): Promise<PartnerRow[]> {
  if (!supabase) {
    await localBillAll();
    const owners = [...new Set((await fetchAllListings()).filter((l) => l.kind === 'rent').map((l) => l.userId))];
    const all = await fetchAllListings();
    return Promise.all(
      owners.map(async (o) => {
        const r = await fetchPartnerReport(o);
        const ws = weekStart(new Date().toISOString().slice(0, 10));
        return { ownerId: o, name: '', phone: all.find((l) => l.userId === o)?.phone ?? '', bikes: r.bikes.length, renting: r.bikes.filter((b) => b.renting).length, totalNet: r.totalNet, totalPaid: r.totalPaid, weekNet: r.weeks.find((w) => w.start === ws)?.net ?? 0 };
      }),
    );
  }
  const { data, error } = await supabase.rpc('admin_partners');
  if (error) throw error;
  return (data as { owner_id: string; name: string; phone: string; bikes: number; renting: number; total_net: number; total_paid: number; week_net: number }[]).map((r) => ({
    ownerId: r.owner_id, name: r.name, phone: r.phone, bikes: Number(r.bikes), renting: Number(r.renting), totalNet: Number(r.total_net), totalPaid: Number(r.total_paid), weekNet: Number(r.week_net),
  }));
}

// screenshot — documents бакетиндеги жол (<ownerId>/...), pickReceipt(ownerId) менен жүктөлөт
export async function addPayout(p: { ownerId: string; amount: number; screenshot?: string; note: string; from?: string; to?: string }): Promise<void> {
  if (!supabase) {
    const all = await read<(Payout & { ownerId: string })[]>(L_PAY, []);
    all.unshift({ id: String(Date.now()), createdAt: new Date().toISOString(), ownerId: p.ownerId, amount: p.amount, screenshot: p.screenshot, note: p.note, periodFrom: p.from, periodTo: p.to });
    await write(L_PAY, all);
    return;
  }
  const { error } = await supabase.rpc('admin_add_payout', { p_owner: p.ownerId, p_amount: p.amount, p_screenshot: p.screenshot ?? null, p_note: p.note, p_from: p.from ?? null, p_to: p.to ?? null });
  if (error) throw error;
}
