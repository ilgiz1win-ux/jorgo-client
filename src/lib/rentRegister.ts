import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config/backend';
import { emptyProfile, fromRow, Profile, Row, toRow } from './account';
import { supabase } from './supabase';

// Ижарага каттоо админ панелде: кардардан Gmail гана алынат, калганын админ толтурат.

export type Renter = { userId: string; email: string; profile: Profile; registered: boolean };

export const isGmailLike = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

export async function lookupRenter(email: string): Promise<Renter | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_rent_lookup', { p_email: email.trim().toLowerCase() });
  if (error) throw error;
  const r = (data as { user_id: string; email: string; has_profile: boolean; profile: Row | null }[])[0];
  if (!r) return null;
  const profile = r.profile ? fromRow(r.profile) : emptyProfile(r.user_id);
  return { userId: r.user_id, email: r.email, profile, registered: !!r.profile?.verified };
}

// Gmail менен аккаунт жок болсо: ошол Gmail'ге кирүү коду жөнөтүлөт — аккаунт ошондо түзүлөт.
// Админдин сессиясына тийбеши үчүн өзүнчө (эсинде сактабаган) клиент колдонулат.
export async function createRenterAccount(email: string): Promise<void> {
  const tmp = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'jorgo-renter-invite' },
  });
  const { error } = await tmp.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } });
  if (error) throw error;
}

export async function saveRenter(userId: string, p: Profile): Promise<void> {
  if (!supabase) return;
  const row = toRow({ ...p, id: userId });
  const { error } = await supabase.rpc('admin_rent_register', {
    p_user: userId,
    p: { ...row, relatives: row.relatives ?? [], passport_issued_by: p.passportIssuedBy ?? '', phone2: p.phone2 ?? '' },
  });
  if (error) throw error;
}
