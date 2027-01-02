import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { base64ToBytes, newId, shrinkOnWeb } from './catalogApi';
import { fetchSections } from './contentApi';
import { supabase } from './supabase';
import { localBalanceOf, localUserId, localWalletAdd } from './wallet';

// Кардарлардын «Велосипедимди сатам» жарыялары (сүрөт + видео).
// Серверде: listings таблицасы, create_listing RPC, 'listings' бакети (037_listings.sql).

export type ListingStatus = 'pending' | 'active' | 'sold' | 'hidden' | 'rejected';
// sale — сатам; rent — партнер ижарага берет (period: күнүнө / жумасына / айына)
export type ListingKind = 'sale' | 'rent';
export type RentPeriod = 'day' | 'week' | 'month';
export type Listing = {
  id: string;
  userId: string;
  title: string;
  price: number;
  description: string;
  phone: string;
  photos: string[];
  video?: string;
  status: ListingStatus;
  fee: number;
  note: string;
  createdAt: string;
  kind: ListingKind;
  period?: RentPeriod;
  city: string;
};
export type ListingSettings = { free: boolean; fee: number; moderation: boolean; rentModeration: boolean };
export const DEFAULT_LISTING_SETTINGS: ListingSettings = { free: true, fee: 200, moderation: true, rentModeration: true };
export const MAX_PHOTOS = 8;
// Велосипед кайсы шаарда сатылат / ижарага берилет (043_listing_city.sql). Тизмеде жок болсо — өзү жазат.
export const DEFAULT_CITY = 'Бишкек';
export const CITIES = ['Бишкек', 'Ош', 'Жалал-Абад', 'Каракол', 'Токмок', 'Кара-Балта', 'Кант', 'Нарын', 'Талас', 'Баткен', 'Балыкчы', 'Чолпон-Ата', 'Өзгөн', 'Кара-Суу', 'Кызыл-Кыя', 'Таш-Көмүр', 'Майлуу-Суу', 'Сокулук', 'Беловодское'] as const;
export const MAX_VIDEO_MB = 50;

type Row = { id: string; user_id: string; title: string; price: number; description: string; phone: string; photos: string[]; video: string | null; status: ListingStatus; fee: number; note: string; created_at: string; kind?: ListingKind; period?: RentPeriod | null; city?: string | null };
const fromRow = (r: Row): Listing => ({
  id: r.id,
  userId: r.user_id,
  title: r.title,
  price: r.price,
  description: r.description ?? '',
  phone: r.phone,
  photos: Array.isArray(r.photos) ? r.photos : [],
  video: r.video ?? undefined,
  status: r.status,
  fee: r.fee ?? 0,
  note: r.note ?? '',
  createdAt: r.created_at,
  kind: r.kind ?? 'sale',
  period: r.period ?? undefined,
  city: r.city || DEFAULT_CITY,
});

const L_LIST = 'jorgo.local.listings';
const L_SET = 'jorgo.local.listingSettings';
export const L_GPS = 'jorgo.local.listingGps';
const read = async <T,>(k: string, d: T): Promise<T> => {
  try {
    const v = await AsyncStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => AsyncStorage.setItem(k, JSON.stringify(v));

// ---------- Жөндөөлөр (админ: акысыз / акылуу, текшерүү) ----------
export async function getListingSettings(): Promise<ListingSettings> {
  const norm = (v: Partial<ListingSettings> | null | undefined): ListingSettings => ({
    free: v?.free !== false,
    fee: Math.max(0, Number(v?.fee) || DEFAULT_LISTING_SETTINGS.fee),
    moderation: v?.moderation !== false,
    rentModeration: v?.rentModeration !== false,
  });
  if (!supabase) return norm(await read<Partial<ListingSettings> | null>(L_SET, null));
  const { data } = await supabase.from('settings').select('value').eq('key', 'listings').maybeSingle();
  return norm(data?.value as Partial<ListingSettings> | null);
}
export async function saveListingSettings(s: ListingSettings): Promise<void> {
  const v = { free: s.free, fee: Math.max(0, Math.round(s.fee)), moderation: s.moderation, rentModeration: s.rentModeration };
  if (!supabase) return write(L_SET, v);
  const { error } = await supabase.from('settings').upsert({ key: 'listings', value: v });
  if (error) throw error;
}

// ---------- Окуу ----------
export async function fetchListings(kind: ListingKind = 'sale'): Promise<Listing[]> {
  if (!supabase) return (await read<Listing[]>(L_LIST, [])).filter((l) => (l.kind ?? 'sale') === kind && (l.status === 'active' || l.status === 'sold')).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const { data, error } = await supabase.from('listings').select('*').eq('kind', kind).in('status', ['active', 'sold']).order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  return (data as Row[]).map(fromRow).sort((a, b) => Number(a.status === 'sold') - Number(b.status === 'sold'));
}
export async function fetchMyListings(userId: string): Promise<Listing[]> {
  if (!supabase) return (await read<Listing[]>(L_LIST, [])).filter((l) => l.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const { data, error } = await supabase.from('listings').select('*').eq('user_id', userId).order('created_at', { ascending: false });
  if (error) throw error;
  return (data as Row[]).map(fromRow);
}
export async function fetchListing(id: string): Promise<Listing | null> {
  if (!supabase) return (await read<Listing[]>(L_LIST, [])).find((l) => l.id === id) ?? null;
  const { data } = await supabase.from('listings').select('*').eq('id', id).maybeSingle();
  return data ? fromRow(data as Row) : null;
}
// Админ: баары
export async function fetchAllListings(): Promise<Listing[]> {
  if (!supabase) return (await read<Listing[]>(L_LIST, [])).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const { data, error } = await supabase.from('listings').select('*').order('created_at', { ascending: false }).limit(300);
  if (error) throw error;
  return (data as Row[]).map(fromRow);
}

// ---------- Сүрөт / видео тандоо жана жүктөө ----------
export type PickedMedia = { uri: string; mime: string; base64?: string; size?: number; duration?: number };

export async function pickPhotos(max: number): Promise<PickedMedia[]> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: max, quality: 0.6, base64: true });
  if (res.canceled) return [];
  return res.assets.slice(0, max).map((a) => ({ uri: a.uri, mime: a.mimeType ?? 'image/jpeg', base64: a.base64 ?? undefined }));
}
export async function takePhoto(): Promise<PickedMedia | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return null;
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6, base64: true });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  return { uri: a.uri, mime: a.mimeType ?? 'image/jpeg', base64: a.base64 ?? undefined };
}
export async function pickVideo(fromCamera = false): Promise<PickedMedia | null> {
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['videos'], videoMaxDuration: 60, quality: 0.7 };
  if (fromCamera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return null;
  }
  const res = fromCamera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  return { uri: a.uri, mime: a.mimeType ?? 'video/mp4', size: a.fileSize ?? undefined, duration: a.duration ?? undefined };
}

const extOf = (mime: string) => (mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : mime.includes('quicktime') ? 'mov' : mime.includes('webm') ? 'webm' : mime.includes('3gp') ? '3gp' : mime.startsWith('video') ? 'mp4' : 'jpg');

async function mediaBytes(m: PickedMedia): Promise<{ bytes: Uint8Array | ArrayBuffer; mime: string; base64?: string }> {
  if (m.mime.startsWith('image/')) {
    let b64 = m.base64 ?? '';
    let mime = m.mime;
    if (!b64 && m.uri.startsWith('data:')) {
      const x = m.uri.match(/^data:([^;]+);base64,(.*)$/);
      if (x) [, mime, b64] = x;
    }
    if (b64) {
      const s = await shrinkOnWeb(b64, mime);
      return { bytes: base64ToBytes(s.base64), mime: s.mimeType, base64: s.base64 };
    }
  }
  const res = await fetch(m.uri);
  return { bytes: await res.arrayBuffer(), mime: m.mime };
}

// Бир файлды жүктөйт, ачык шилтемесин кайтарат
export async function uploadListingMedia(userId: string, m: PickedMedia): Promise<string> {
  const { bytes, mime, base64 } = await mediaBytes(m);
  const size = bytes instanceof ArrayBuffer ? bytes.byteLength : bytes.length;
  if (size > MAX_VIDEO_MB * 1024 * 1024) throw new Error('too_big');
  if (!supabase) {
    if (base64) return `data:${mime};base64,${base64}`;
    return m.uri; // демо: видео ушул түзмөктө гана
  }
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extOf(mime)}`;
  const { error } = await supabase.storage.from('listings').upload(path, bytes, { contentType: mime });
  if (error) throw error;
  return supabase.storage.from('listings').getPublicUrl(path).data.publicUrl;
}

// ---------- Жарыя берүү ----------
export type CreateResult = { ok: true; id: string; status: ListingStatus } | { ok: false; error: 'login' | 'gps' | 'balance' | 'blocked' | 'too_many' | 'bike_limit' | 'disabled' | 'error'; message?: string };

export async function createListing(input: { title: string; price: number; description: string; phone: string; photos: string[]; video?: string; kind?: ListingKind; period?: RentPeriod; gps?: string; city?: string }): Promise<CreateResult> {
  const kind: ListingKind = input.kind ?? 'sale';
  const { gps, city: cityIn, ...rest } = input;
  const city = (cityIn ?? '').trim().slice(0, 40) || DEFAULT_CITY;
  // Ижарага берүүдө GPS трекердин номери милдеттүү (кеминде 5 цифра)
  if (kind === 'rent' && (gps ?? '').replace(/\D/g, '').length < 5) return { ok: false, error: 'gps' };
  if (!supabase) {
    const uid = await localUserId();
    if (!uid) return { ok: false, error: 'login' };
    const sec = await fetchSections();
    if (!(kind === 'rent' ? sec.partnerRent.enabled : sec.sell.enabled)) return { ok: false, error: 'disabled' };
    // Ижара велосипеди: 10 акысыз, андан ашыгы — кошумча орун менен (050)
    if (kind === 'rent') {
      const { localBikeLimit } = await import('./partnerPlans');
      const lim = await localBikeLimit(uid);
      if (lim.used >= lim.limit) return { ok: false, error: 'bike_limit' };
    }
    const cfg = await getListingSettings();
    const fee = cfg.free ? 0 : cfg.fee;
    if (fee > 0 && (await localBalanceOf(uid)) < fee) return { ok: false, error: 'balance' };
    const all = await read<Listing[]>(L_LIST, []);
    const modr = kind === 'rent' ? cfg.rentModeration : cfg.moderation;
    const l: Listing = { id: newId('ls'), userId: uid, ...rest, city, kind, period: kind === 'rent' ? (input.period ?? 'day') : undefined, status: modr ? 'pending' : 'active', fee, note: '', createdAt: new Date().toISOString() };
    await write(L_LIST, [l, ...all]);
    if (kind === 'rent') await write(L_GPS, { ...(await read<Record<string, string>>(L_GPS, {})), [l.id]: (gps ?? '').trim() });
    if (fee > 0) await localWalletAdd(uid, -fee, 'adjust', `Жарыя: ${input.title}`);
    return { ok: true, id: l.id, status: l.status };
  }
  const { data, error } = await supabase.rpc('create_listing', {
    p_title: input.title,
    p_price: input.price,
    p_description: input.description,
    p_phone: input.phone,
    p_photos: input.photos,
    p_video: input.video ?? null,
    p_kind: kind,
    p_period: kind === 'rent' ? (input.period ?? 'day') : null,
    p_gps: kind === 'rent' ? (gps ?? '').trim() : null,
    p_city: city,
  });
  if (error) {
    const m = error.message;
    if (/login_required/.test(m)) return { ok: false, error: 'login' };
    if (/gps_required/.test(m)) return { ok: false, error: 'gps' };
    if (/low_balance/.test(m)) return { ok: false, error: 'balance' };
    if (/blocked/.test(m)) return { ok: false, error: 'blocked' };
    if (/bike_limit/.test(m)) return { ok: false, error: 'bike_limit' };
    if (/too_many/.test(m)) return { ok: false, error: 'too_many' };
    if (/sell_disabled|rent_partner_disabled/.test(m)) return { ok: false, error: 'disabled' };
    return { ok: false, error: 'error', message: m };
  }
  const l = await fetchListing(String(data));
  return { ok: true, id: String(data), status: l?.status ?? 'pending' };
}

// Ээси же админ: абалын өзгөртүү (админ кошумча түшүндүрмө жаза алат)
export async function setListingStatus(id: string, status: ListingStatus, note?: string): Promise<void> {
  if (!supabase) {
    const all = await read<Listing[]>(L_LIST, []);
    await write(L_LIST, all.map((l) => (l.id === id ? { ...l, status, note: note ?? l.note } : l)));
    return;
  }
  const patch: Record<string, unknown> = { status };
  if (note !== undefined) patch.note = note;
  const { error } = await supabase.from('listings').update(patch).eq('id', id);
  if (error) throw error;
}

export async function deleteListing(id: string): Promise<void> {
  if (!supabase) {
    const all = await read<Listing[]>(L_LIST, []);
    await write(L_LIST, all.filter((l) => l.id !== id));
    return;
  }
  const { error } = await supabase.from('listings').delete().eq('id', id);
  if (error) throw error;
}

// Ижара жарыясынын GPS трекер номери — ээсине жана админге гана көрүнөт
export async function fetchListingGps(listingId: string): Promise<string | null> {
  if (!supabase) return (await read<Record<string, string>>(L_GPS, {}))[listingId] ?? null;
  const { data } = await supabase.from('listing_gps').select('gps_number').eq('listing_id', listingId).maybeSingle();
  return (data?.gps_number as string | undefined) ?? null;
}

// Күндүк баа: күнүнө — баасы, жумасына — /7, айына — /30 (серверде listing_daily_price)
export const dailyOf = (l: Pick<Listing, 'price' | 'period'>) => (l.period === 'week' ? Math.round(l.price / 7) : l.period === 'month' ? Math.round(l.price / 30) : l.price);

// Ээси GPS номерин өзгөртөт (админге билдирме барат)
export async function updateListingGps(listingId: string, gps: string): Promise<void> {
  if (gps.replace(/\D/g, '').length < 5) throw new Error('gps');
  if (!supabase) {
    await write(L_GPS, { ...(await read<Record<string, string>>(L_GPS, {})), [listingId]: gps.trim() });
    return;
  }
  const { error } = await supabase.from('listing_gps').update({ gps_number: gps.trim().slice(0, 40) }).eq('listing_id', listingId);
  if (error) throw error;
}

// Эски жарыяларда (демо) шаар жок болушу мүмкүн
export const cityOf = (l: Pick<Listing, 'city'>) => (l.city || '').trim() || DEFAULT_CITY;
