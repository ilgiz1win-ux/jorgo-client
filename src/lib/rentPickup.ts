import AsyncStorage from '@react-native-async-storage/async-storage';
import { newId } from './catalogApi';
import { supabase } from './supabase';
import { localUserId } from './wallet';

// Партнердун велосипедин ижарага алуу: брондоо + алып кетүүчү жер (040_rent_pickup.sql).
// Дарек брондогон кардарга гана көрүнөт.

export type Place = { address: string; lat?: number; lng?: number };
export type BookingStatus = 'requested' | 'taken' | 'refused' | 'cancelled';
export type Booking = { id: string; listingId: string; userId: string; ownerId: string; customerName: string; customerPhone: string; status: BookingStatus; note: string; createdAt: string };

type BRow = { id: string; listing_id: string; user_id: string; owner_id: string; customer_name: string; customer_phone: string; status: BookingStatus; note: string; created_at: string };
const fromRow = (r: BRow): Booking => ({ id: r.id, listingId: r.listing_id, userId: r.user_id, ownerId: r.owner_id, customerName: r.customer_name ?? '', customerPhone: r.customer_phone ?? '', status: r.status, note: r.note ?? '', createdAt: r.created_at });

export const hasPlace = (p: Place | null | undefined): p is Place => !!p && (!!p.address.trim() || p.lat != null);

// Карталар: 2GIS (Бишкекте эң көп колдонулат) жана Google Maps
export function twoGisLink(p: Place): string {
  if (p.lat != null && p.lng != null) return `https://2gis.kg/bishkek/geo/${p.lng},${p.lat}`;
  return `https://2gis.kg/bishkek/search/${encodeURIComponent(p.address)}`;
}
export function googleMapsLink(p: Place): string {
  const q = p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : `${p.address}, Бишкек`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

// ---------- Демо режим (сервер жок) ----------
const L_PLACES = 'jorgo.local.listingPlaces';
const L_BOOK = 'jorgo.local.listingBookings';
const read = async <T,>(k: string, d: T): Promise<T> => {
  try {
    const v = await AsyncStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => AsyncStorage.setItem(k, JSON.stringify(v)).catch(() => {});

// ---------- Дарек ----------
export async function getPlace(listingId: string): Promise<Place | null> {
  if (!supabase) return (await read<Record<string, Place>>(L_PLACES, {}))[listingId] ?? null;
  const { data } = await supabase.from('listing_places').select('address, lat, lng').eq('listing_id', listingId).maybeSingle();
  return data ? { address: data.address ?? '', lat: data.lat ?? undefined, lng: data.lng ?? undefined } : null;
}
export async function savePlace(listingId: string, p: Place): Promise<void> {
  const v = { address: p.address.trim().slice(0, 200), lat: p.lat ?? null, lng: p.lng ?? null };
  if (!supabase) {
    const all = await read<Record<string, Place>>(L_PLACES, {});
    await write(L_PLACES, { ...all, [listingId]: { address: v.address, lat: p.lat, lng: p.lng } });
    return;
  }
  const { error } = await supabase.from('listing_places').upsert({ listing_id: listingId, ...v });
  if (error) throw error;
}

// ---------- Брондоо ----------
export type BookError = 'login' | 'docs' | 'own' | 'not_available' | 'blocked' | 'too_many' | 'disabled' | 'error';
export async function bookListing(listingId: string, me?: { name: string; phone: string }): Promise<{ ok: true; id: string } | { ok: false; error: BookError }> {
  if (!supabase) {
    const uid = await localUserId();
    if (!uid) return { ok: false, error: 'login' };
    const all = await read<Booking[]>(L_BOOK, []);
    const open = all.find((b) => b.listingId === listingId && b.userId === uid && (b.status === 'requested' || b.status === 'taken'));
    if (open) return { ok: true, id: open.id };
    const b: Booking = { id: newId('bk'), listingId, userId: uid, ownerId: '', customerName: me?.name ?? '', customerPhone: me?.phone ?? '', status: 'requested', note: '', createdAt: new Date().toISOString() };
    await write(L_BOOK, [b, ...all]);
    return { ok: true, id: b.id };
  }
  const { data, error } = await supabase.rpc('book_listing', { p_listing: listingId });
  if (error) {
    const m = error.message;
    if (/login_required/.test(m)) return { ok: false, error: 'login' };
    if (/docs_required/.test(m)) return { ok: false, error: 'docs' };
    if (/own_listing/.test(m)) return { ok: false, error: 'own' };
    if (/not_available|not_found/.test(m)) return { ok: false, error: 'not_available' };
    if (/blocked/.test(m)) return { ok: false, error: 'blocked' };
    if (/too_many/.test(m)) return { ok: false, error: 'too_many' };
    if (/disabled/.test(m)) return { ok: false, error: 'disabled' };
    return { ok: false, error: 'error' };
  }
  return { ok: true, id: String(data) };
}

// Кардар: ушул жарыядагы акыркы брондоосу
export async function fetchMyBooking(listingId: string, userId: string): Promise<Booking | null> {
  if (!supabase) return (await read<Booking[]>(L_BOOK, [])).find((b) => b.listingId === listingId && b.userId === userId) ?? null;
  const { data } = await supabase.from('listing_bookings').select('*').eq('listing_id', listingId).eq('user_id', userId).order('created_at', { ascending: false }).limit(1).maybeSingle();
  return data ? fromRow(data as BRow) : null;
}
// Ээси (жана админ): жарыясына келген брондоолор
export async function fetchListingBookings(listingId: string): Promise<Booking[]> {
  if (!supabase) return (await read<Booking[]>(L_BOOK, [])).filter((b) => b.listingId === listingId);
  const { data, error } = await supabase.from('listing_bookings').select('*').eq('listing_id', listingId).order('created_at', { ascending: false }).limit(50);
  if (error) throw error;
  return (data as BRow[]).map(fromRow);
}
// кардар: 'refused'; ээси: 'taken' | 'cancelled'
export async function setBookingStatus(id: string, status: 'refused' | 'taken' | 'cancelled', note = ''): Promise<void> {
  if (!supabase) {
    const all = await read<Booking[]>(L_BOOK, []);
    const b = all.find((x) => x.id === id);
    await write(
      L_BOOK,
      all.map((x) => (x.id === id ? { ...x, status, note, customerPhone: status === 'taken' ? x.customerPhone : '' } : status === 'taken' && b && x.listingId === b.listingId && x.status === 'requested' ? { ...x, status: 'cancelled' as const, customerPhone: '' } : x)),
    );
    return;
  }
  const { error } = await supabase.rpc('set_booking_status', { p_booking: id, p_status: status, p_note: note });
  if (error) throw error;
}
