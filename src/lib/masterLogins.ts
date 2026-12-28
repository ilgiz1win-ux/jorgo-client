import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

// Мастерлердин өз аккаунттары (046): мастер өз Gmail'и менен админ панелге кирип, QR сканерлеп ремонт жазат.
// Мастер «точка» ролундагы админ + кайсы мастер экени. Ремонт ошол мастердин атына жазылат.
export type MasterLogin = { masterId: string; email: string; state: 'active' | 'invited' };
export type AdminMaster = { id: string; name: string; branch: string };

// Демо режим (сервер жок): ушул түзмөктө сакталат
const LOCAL = 'jorgo.local.masterLogins';
type LocalRow = { masterId: string; email: string; name: string; branch: string };
const readLocal = async (): Promise<LocalRow[]> => {
  try {
    return JSON.parse((await AsyncStorage.getItem(LOCAL)) ?? '[]') as LocalRow[];
  } catch {
    return [];
  }
};

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function fetchMasterLogins(): Promise<Record<string, MasterLogin>> {
  if (!supabase) return Object.fromEntries((await readLocal()).map((r) => [r.masterId, { masterId: r.masterId, email: r.email, state: 'active' as const }]));
  const { data, error } = await supabase.rpc('admin_master_logins');
  if (error) return {};
  return Object.fromEntries((data as { master_id: string; email: string; state: string }[]).map((r) => [r.master_id, { masterId: r.master_id, email: r.email, state: r.state === 'invited' ? 'invited' : 'active' }]));
}

// Башкы админ: мастерге Gmail коюу (бош — алып салуу). Жообу: 'added' | 'invited' | 'removed'
export async function setMasterLogin(master: { id: string; name: string; branch: string }, email: string): Promise<'added' | 'invited' | 'removed'> {
  const mail = email.trim().toLowerCase();
  if (mail && !EMAIL_RE.test(mail)) throw new Error('Gmail дареги туура эмес');
  if (mail && !master.branch.trim()) throw new Error('Мастердин точкасы коюлган эмес — адегенде «Мастерлер» бөлүмүнөн точкасын тандаңыз');
  if (!supabase) {
    const rows = (await readLocal()).filter((r) => r.masterId !== master.id && r.email !== mail);
    if (mail) rows.push({ masterId: master.id, email: mail, name: master.name, branch: master.branch });
    await AsyncStorage.setItem(LOCAL, JSON.stringify(rows));
    return mail ? 'added' : 'removed';
  }
  const { data, error } = await supabase.rpc('admin_master_login_set', { p_master: master.id, p_email: mail });
  if (error) {
    const m = error.message;
    if (m.includes('admin_master_login_set')) throw new Error('SQL иштетиле элек (046_master_logins.sql)');
    if (m.includes('already admin')) throw new Error('Бул Gmail башка админдин аккаунту — мастерге башка Gmail жазыңыз');
    if (m.includes('main admin only')) throw new Error('Башкы админ гана өзгөртө алат');
    if (m.includes('master branch required')) throw new Error('Мастердин точкасы коюлган эмес');
    throw new Error(m);
  }
  return data === 'invited' ? 'invited' : data === 'removed' ? 'removed' : 'added';
}

// Кирген колдонуучуга чакыруу болсо — админдер тизмесине кошулат (046 жок болсо — эч нерсе)
export async function claimAdminInvite(): Promise<void> {
  if (!supabase) return;
  await supabase.rpc('admin_claim_invite').then(
    () => undefined,
    () => undefined,
  );
}

export async function fetchAdminMaster(): Promise<AdminMaster | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_admin_master');
  if (error || !data) return null;
  const d = data as { id: string; name: string; branch: string };
  return { id: d.id, name: d.name ?? '', branch: d.branch ?? '' };
}

// Демо: Gmail коду менен кирген мастер
export async function localMasterByEmail(email: string): Promise<AdminMaster | null> {
  const r = (await readLocal()).find((x) => x.email === email.trim().toLowerCase());
  return r ? { id: r.masterId, name: r.name, branch: r.branch } : null;
}
