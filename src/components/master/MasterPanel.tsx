import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { LoginForm } from '../account/LoginForm';
import { SectionTitle } from '../ui';
import { colors, radius } from '../../config/theme';
import { useAccount } from '../../context/AccountContext';
import { TKey, useT } from '../../i18n';
import { useContent } from '../../context/ContentContext';
import { fetchMasterRepairs, fetchRepairs, fmtVisit, myMasterId, Repair, RepairStatus, updateRepair } from '../../lib/repairs';
import { mapLink } from '../../lib/rentRequests';
import { formatPrice } from '../../lib/format';
import { PhotoStrip } from '../repair/PhotoStrip';
import { VisitPicker } from '../repair/VisitPicker';
import { Chip } from '../ui';
import { ChatButton } from '../chat/ChatButton';
import { MasterWork } from './MasterWork';
import { supabase } from '../../lib/supabase';
import { AdminMaster, fetchAdminMaster, localMasterByEmail } from '../../lib/masterLogins';

const LOGO = require('../../../assets/brand/logo.png');

const COLOR: Record<RepairStatus, string> = { new: '#2563EB', accepted: '#0D9488', in_progress: '#D97706', done: colors.success, cancelled: colors.danger };
const NEXT: Record<RepairStatus, RepairStatus[]> = {
  new: ['accepted', 'cancelled'],
  accepted: ['in_progress', 'done', 'cancelled'],
  in_progress: ['done', 'cancelled'],
  done: [],
  cancelled: [],
};
const ACTION: Record<RepairStatus, TKey> = { new: 'mp.status.new', accepted: 'mp.accept', in_progress: 'mp.progress', done: 'mp.done', cancelled: 'mp.cancel' };
const fmt = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function RepairCard({ r, mine, onChange, onTake }: { r: Repair; mine: boolean; onChange: (n: Repair) => void; onTake: (etaAt: string) => void }) {
  const { t } = useT();
  const [note, setNote] = useState(r.masterNote);
  const [busy, setBusy] = useState(false);
  // Кабыл алууда качан барарын тандайт: 'take' — бош заказды алуу, 'accept' — өзүнө түшкөндү кабыл алуу, 'change' — убакытты өзгөртүү
  const [etaFor, setEtaFor] = useState<'take' | 'accept' | 'change' | null>(null);
  const [eta, setEta] = useState<string | undefined>();
  // «Бүттү» басканда канча акы алганын жазат
  const [priceOpen, setPriceOpen] = useState(false);
  const [price, setPrice] = useState(r.price != null ? String(r.price) : '');
  const quick = [30, 60, 90, 120, 180];
  const confirmEta = async () => {
    if (!eta) return;
    const mode = etaFor;
    setEtaFor(null);
    if (mode === 'take') onTake(eta);
    else await apply(mode === 'accept' ? { status: 'accepted', etaAt: eta } : { etaAt: eta });
  };
  const etaBox = etaFor && (
    <View style={styles.etaBox}>
      <Text style={{ fontWeight: '900', color: colors.text }}>🕘 {r.outcall ? t('mp.etaQ') : t('mp.etaShopQ')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {quick.map((m) => {
          const iso = new Date(Date.now() + m * 60000).toISOString();
          const on = !!eta && Math.abs(new Date(eta).getTime() - new Date(iso).getTime()) < 90000;
          return <Chip key={m} label={m < 60 ? t('mp.inMin', { n: m }) : t('mp.inHour', { n: String(m / 60).replace('.', ',') })} active={on} onPress={() => setEta(iso)} />;
        })}
      </View>
      <VisitPicker value={eta} onChange={setEta} labels={[t('repair.today'), t('repair.tomorrow'), t('repair.dayAfter')]} dayLabel={t('mp.etaExact')} timeLabel={t('repair.whenTime')} />
      {!!eta && <Text style={{ color: colors.primary, fontWeight: '800' }}>✅ {fmtVisit(eta)}</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable onPress={() => setEtaFor(null)} style={[styles.action, { borderColor: colors.muted }]}>
          <Text style={{ color: colors.muted, fontWeight: '800' }}>{t('my.no')}</Text>
        </Pressable>
        <Pressable disabled={!eta || busy} onPress={confirmEta} style={[styles.action, { flex: 1, backgroundColor: colors.primary, borderColor: colors.primary, opacity: eta ? 1 : 0.5 }]}>
          <Text style={{ color: '#fff', fontWeight: '800' }}>{etaFor === 'change' ? t('mp.etaSave') : t('mp.etaConfirm')}</Text>
        </Pressable>
      </View>
    </View>
  );
  const apply = async (patch: { status?: RepairStatus; masterNote?: string; arrived?: boolean; etaAt?: string; price?: number | null }) => {
    setBusy(true);
    try {
      const n = await updateRepair(r.id, patch);
      if (n) onChange(n);
    } catch {
      // байланыш жок — кийин кайра
    }
    setBusy(false);
  };
  return (
    <View style={[styles.card, { borderLeftColor: COLOR[r.status] }]}>
      <View style={styles.row}>
        <Text style={styles.num}>№{r.number}</Text>
        <Text style={[styles.badge, { backgroundColor: COLOR[r.status] }]}>{t(`mp.status.${r.status}` as TKey)}</Text>
        <Text style={styles.date}>{fmt(r.createdAt)}</Text>
      </View>
      <Pressable style={styles.row} onPress={() => Linking.openURL(`tel:${r.phone.replace(/[^\d+]/g, '')}`)}>
        <MaterialCommunityIcons name="account" size={18} color={colors.muted} />
        <Text style={styles.name}>{r.name}</Text>
        <MaterialCommunityIcons name="phone" size={18} color={colors.primary} />
        <Text style={styles.phone}>{r.phone}</Text>
      </Pressable>
      <PhotoStrip photos={r.photos} size={96} />
      {(!!r.problem || r.services.length > 0 || !!r.bike) && (
        <View style={styles.block}>
          <Text style={styles.blockLabel}>❓ {t('mp.what')}</Text>
          {!!r.bike && <Text style={styles.text}>🚲 {r.bike}</Text>}
          {r.services.length > 0 && <Text style={styles.text}>🔧 {r.services.join(', ')}</Text>}
          {!!r.problem && <Text style={styles.text}>💬 {r.problem}</Text>}
        </View>
      )}
      <View style={styles.block}>
        <Text style={styles.blockLabel}>📍 {t('mp.where')}</Text>
        {r.outcall ? (
          <>
            <Text style={[styles.text, { color: colors.primary, fontWeight: '800' }]}>{t('mp.outcall')}</Text>
            {!!r.address && <Text style={[styles.text, { fontWeight: '700' }]}>🏠 {r.address}</Text>}
            {r.lat != null && r.lng != null && (
              <Pressable onPress={() => Linking.openURL(mapLink(r.lat!, r.lng!))} style={styles.mapBtn}>
                <MaterialCommunityIcons name="map-marker-radius" size={18} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '800' }}>{t('mp.map')}</Text>
              </Pressable>
            )}
          </>
        ) : (
          <Text style={styles.text}>🏪 {t('mp.atShop')}{r.branch ? `: ${r.branch}` : ''}</Text>
        )}
      </View>
      {r.outcall && mine && (r.status === 'accepted' || r.status === 'in_progress') && !r.arrivedAt && (
        <Pressable disabled={busy} onPress={() => apply({ arrived: true })} style={[styles.action, { backgroundColor: '#2563EB', borderColor: '#2563EB' }]}>
          <Text style={{ color: '#fff', fontWeight: '900' }}>{t('mp.arrived')}</Text>
        </Pressable>
      )}
      {!!r.arrivedAt && <Text style={[styles.text, { color: '#2563EB', fontWeight: '800' }]}>✅ {t('mp.arrivedAt', { v: fmtVisit(r.arrivedAt) })}</Text>}
      {!!r.visitAt && (
        <View style={styles.block}>
          <Text style={styles.blockLabel}>🕘 {t('mp.whenVisit')}</Text>
          <Text style={[styles.text, { fontWeight: '900', fontSize: 16 }]}>{fmtVisit(r.visitAt)}</Text>
        </View>
      )}
      {!!r.bring && (
        <View style={[styles.block, { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}>
          <Text style={[styles.blockLabel, { color: '#92400E' }]}>🧰 {t('mp.bring')}</Text>
          <Text style={[styles.text, { fontWeight: '700' }]}>{r.bring}</Text>
        </View>
      )}

      {!!r.etaAt && r.status !== 'done' && r.status !== 'cancelled' && (
        <View style={[styles.block, { backgroundColor: '#ECFDF5', borderColor: colors.primary }]}>
          <Text style={styles.blockLabel}>✅ {t('mp.myEta')}</Text>
          <Text style={[styles.text, { fontWeight: '900', fontSize: 16 }]}>{fmtVisit(r.etaAt)}</Text>
        </View>
      )}
      {etaBox}
      {!mine ? (
        !etaFor && (
          <Pressable disabled={busy} onPress={() => { setEta(undefined); setEtaFor('take'); }} style={[styles.action, { backgroundColor: colors.primary, borderColor: colors.primary }]}>
            <Text style={{ color: '#fff', fontWeight: '800' }}>✋ {t('mp.take')}</Text>
          </Pressable>
        )
      ) : (
        <>
          {priceOpen && (
            <View style={styles.etaBox}>
              <Text style={{ fontWeight: '900', color: colors.text }}>💰 {t('mp.priceQ')}</Text>
              <TextInput
                value={price}
                onChangeText={(v) => setPrice(v.replace(/\D/g, '').slice(0, 7))}
                keyboardType="number-pad"
                placeholder="0"
                placeholderTextColor={colors.muted}
                style={[styles.input, { fontSize: 18, fontWeight: '800' }]}
                autoFocus
              />
              <Text style={styles.muted}>{t('mp.priceHint')}</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => setPriceOpen(false)} style={[styles.action, { borderColor: colors.muted }]}>
                  <Text style={{ color: colors.muted, fontWeight: '800' }}>{t('my.no')}</Text>
                </Pressable>
                <Pressable
                  disabled={busy || price === ''}
                  onPress={() => {
                    setPriceOpen(false);
                    apply({ status: 'done', price: Number(price) });
                  }}
                  style={[styles.action, { flex: 1, backgroundColor: colors.success, borderColor: colors.success, opacity: price === '' ? 0.5 : 1 }]}
                >
                  <Text style={{ color: '#fff', fontWeight: '900', textAlign: 'center' }}>✅ {t('mp.done')}</Text>
                </Pressable>
              </View>
            </View>
          )}
          {r.status === 'done' && !!r.rating && <Text style={[styles.text, { color: '#B45309', fontWeight: '800' }]}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)} {t('rate.client')}{r.ratingNote ? ` · «${r.ratingNote}»` : ''}</Text>}
          {r.status === 'done' && r.price != null && <Text style={[styles.text, { color: colors.success, fontWeight: '900' }]}>💰 {t('mp.priceGot', { v: formatPrice(r.price) })}</Text>}
          {NEXT[r.status].length > 0 && !etaFor && !priceOpen && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(r.status === 'accepted' || r.status === 'in_progress') && (
                <Pressable disabled={busy} onPress={() => { setEta(r.etaAt); setEtaFor('change'); }} style={[styles.action, { borderColor: colors.primary }]}>
                  <Text style={{ color: colors.primary, fontWeight: '800' }}>🕘 {t('mp.etaChange')}</Text>
                </Pressable>
              )}
              {NEXT[r.status].map((s) => (
                <Pressable key={s} disabled={busy} onPress={() => (s === 'accepted' ? (setEta(undefined), setEtaFor('accept')) : s === 'done' ? setPriceOpen(true) : apply({ status: s }))} style={[styles.action, { borderColor: COLOR[s] }]}>
                  <Text style={{ color: COLOR[s], fontWeight: '800' }}>{t(ACTION[s])}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {r.status !== 'done' && r.status !== 'cancelled' && (
            <View style={{ gap: 6 }}>
              <TextInput value={note} onChangeText={setNote} placeholder={t('mp.note')} placeholderTextColor={colors.muted} style={styles.input} />
              {note.trim() !== r.masterNote && (
                <Pressable disabled={busy} onPress={() => apply({ masterNote: note.trim() })} style={[styles.action, { borderColor: colors.primary, alignSelf: 'flex-start' }]}>
                  <Text style={{ color: colors.primary, fontWeight: '800' }}>{t('mp.saveNote')}</Text>
                </Pressable>
              )}
            </View>
          )}
        </>
      )}
    </View>
  );
}

function Stat({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <View style={[styles.stat, { borderColor: color }]}>
      <Text style={[styles.statN, { color }]}>{n}</Text>
      <Text style={styles.statL}>{label}</Text>
    </View>
  );
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

function Panel() {
  const { t } = useT();
  const { profile, signOut } = useAccount();
  const { masters } = useContent();
  const [masterId, setMasterId] = useState<string | null | undefined>(undefined);
  const [list, setList] = useState<Repair[]>([]);
  const [own, setOwn] = useState<Repair[]>([]);
  const [loading, setLoading] = useState(false);
  // Админ Gmail'ин жазган мастер: жумушка чыгуу, выезд, пайыз, акча
  const [gm, setGm] = useState<AdminMaster | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const id = await myMasterId(profile?.id, profile?.email);
    setMasterId(id);
    setGm(id ? (supabase ? await fetchAdminMaster() : profile?.email ? await localMasterByEmail(profile.email) : null) : null);
    if (id) {
      const [l, o] = await Promise.all([fetchRepairs().catch(() => []), fetchMasterRepairs(id).catch(() => [])]);
      setList(l);
      setOwn(o);
    }
    setLoading(false);
  }, [profile]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (masterId === undefined) {
    return <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />;
  }
  if (masterId === null) {
    return (
      <View style={{ padding: 24, alignItems: 'center', gap: 14 }}>
        <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="Jorgo" />
        <MaterialCommunityIcons name="account-hard-hat" size={44} color={colors.muted} />
        <Text style={{ color: colors.muted, textAlign: 'center', fontSize: 15, lineHeight: 21 }}>{t('mp.notMaster2')}</Text>
        {!!profile?.email && !profile.email.endsWith('.jorgo.app') && <Text style={{ color: colors.text, fontWeight: '800' }}>📧 {profile.email}</Text>}
        <Pressable onPress={() => signOut()} style={[styles.action, { borderColor: colors.primary, paddingHorizontal: 18 }]}>
          <Text style={{ color: colors.primary, fontWeight: '800' }}>{t('mp.otherAccount')}</Text>
        </Pressable>
      </View>
    );
  }
  const me = masters.find((m) => m.id === masterId);
  const replace = (n: Repair) => {
    setList((l) => l.map((x) => (x.id === n.id ? n : x)));
    setOwn((l) => (l.some((x) => x.id === n.id) ? l.map((x) => (x.id === n.id ? n : x)) : [n, ...l]));
  };
  // Менин заказдарым — эки булактан бириктирилет
  const byId = new Map<string, Repair>();
  [...own, ...list.filter((r) => r.masterId === masterId)].forEach((r) => byId.set(r.id, r));
  const mine = [...byId.values()].sort((x, y) => y.createdAt.localeCompare(x.createdAt));
  const free = list.filter((r) => !r.masterId);
  const active = mine.filter((r) => r.status !== 'done' && r.status !== 'cancelled');
  const closed = mine.filter((r) => r.status === 'done' || r.status === 'cancelled');
  const done = mine.filter((r) => r.status === 'done');
  const now = new Date();
  const doneAt = (r: Repair) => new Date(r.doneAt ?? r.updatedAt ?? r.createdAt);
  const today = done.filter((r) => sameDay(doneAt(r), now)).length;
  const month = done.filter((r) => {
    const d = doneAt(r);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;
  const rating = me?.rating ?? 0;
  const earned = (f: (r: Repair) => boolean) => done.filter(f).reduce((s, r) => s + (r.price ?? 0), 0);
  const earnedToday = earned((r) => sameDay(doneAt(r), now));
  const earnedMonth = earned((r) => doneAt(r).getMonth() === now.getMonth() && doneAt(r).getFullYear() === now.getFullYear());

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View style={{ alignItems: 'center' }}>
        <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="Jorgo" />
      </View>
      <View style={styles.summary}>
        <Text style={{ fontWeight: '900', color: colors.text, fontSize: 16 }}>👷 {me?.name ?? ''}</Text>
        <Text style={styles.muted}>⭐ {rating.toFixed(1)} · {t('mp.stat.today')}: {today} · {t('mp.stat.month')}: {month}</Text>
        <Text style={[styles.muted, { color: colors.success, fontWeight: '800' }]}>💰 {t('mp.stat.today')}: {formatPrice(earnedToday)} · {t('mp.stat.month')}: {formatPrice(earnedMonth)}</Text>
      </View>
      {gm && (
        <MasterWork
          me={gm}
          embedded
          actions={
            <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable onPress={() => router.push('/master-scan')} style={[styles.action, { flex: 1, backgroundColor: colors.primary, borderColor: colors.primary, flexDirection: 'row', gap: 6, justifyContent: 'center' }]} accessibilityRole="button">
                <MaterialCommunityIcons name="qrcode-scan" size={18} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '800' }}>QR · ремонт жазуу</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/master-repairs')} style={[styles.action, { flex: 1, borderColor: colors.primary, flexDirection: 'row', gap: 6, justifyContent: 'center' }]} accessibilityRole="button">
                <MaterialCommunityIcons name="wrench-cog" size={18} color={colors.primary} />
                <Text style={{ color: colors.primary, fontWeight: '800' }}>Ремонттарым</Text>
              </Pressable>
            </View>
            <Pressable onPress={() => router.push('/account')} style={[styles.action, { borderColor: colors.primary, flexDirection: 'row', gap: 6, justifyContent: 'center' }]} accessibilityRole="button">
              <MaterialCommunityIcons name="account-circle" size={18} color={colors.primary} />
              <Text style={{ color: colors.primary, fontWeight: '800' }}>Аккаунт · чыгуу</Text>
            </Pressable>
            </>
          }
        />
      )}
      <ChatButton compact />

      {free.length > 0 && <SectionTitle>{`${t('mp.free')} (${free.length})`}</SectionTitle>}
      {free.map((r) => (
        <RepairCard
          key={r.id}
          r={r}
          mine={false}
          onChange={replace}
          onTake={(etaAt) => masterId && updateRepair(r.id, { masterId, status: 'accepted', etaAt }).then((n) => n && replace(n)).catch(() => load())}
        />
      ))}
      <SectionTitle>{`${t('mp.mine')} (${active.length})`}</SectionTitle>
      {!loading && active.length === 0 && <Text style={styles.muted}>{t('mp.empty')}</Text>}
      {active.map((r) => (
        <RepairCard key={r.id} r={r} mine onChange={replace} onTake={() => undefined} />
      ))}
      {closed.length > 0 && <SectionTitle>{`${t('mp.status.done')} / ${t('mp.status.cancelled')} (${closed.length})`}</SectionTitle>}
      {closed.slice(0, 20).map((r) => (
        <RepairCard key={r.id} r={r} mine onChange={replace} onTake={() => undefined} />
      ))}
      <SectionTitle>{t('mp.myAccount')}</SectionTitle>
      <View style={styles.profile}>
        <View style={styles.photo}>
          {me?.photoUrl ? <Image source={{ uri: me.photoUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <MaterialCommunityIcons name="account-hard-hat" size={40} color={colors.primary} />}
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.meName}>{me?.name ?? profile?.fullName ?? ''}</Text>
          {!!me?.specialty && <Text style={{ color: colors.primary, fontWeight: '600' }}>{me.specialty}</Text>}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
            {[1, 2, 3, 4, 5].map((k) => (
              <MaterialCommunityIcons key={k} name={rating >= k ? 'star' : rating >= k - 0.5 ? 'star-half-full' : 'star-outline'} size={18} color="#F59E0B" />
            ))}
            <Text style={{ marginLeft: 4, fontWeight: '800', color: colors.text }}>{rating.toFixed(1)}</Text>
          </View>
          <Text style={styles.muted}>{[me?.branch && `📍 ${me.branch}`, me?.hoursFrom && me?.hoursTo && `🕘 ${me.hoursFrom}–${me.hoursTo}`, profile?.phone && `📞 ${profile.phone}`].filter(Boolean).join(' · ')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
            <Text style={styles.pill}>{me?.active === false ? t('mp.st.hidden') : t('mp.st.active')}</Text>
            <Text style={styles.pill}>{me?.outcall ? t('mp.outcallOn') : t('mp.outcallOff')}</Text>
          </View>
        </View>
      </View>
      <View style={styles.stats}>
        <Stat n={today} label={t('mp.stat.today')} color={colors.success} />
        <Stat n={month} label={t('mp.stat.month')} color={colors.primary} />
        <Stat n={done.length} label={t('mp.stat.total')} color={colors.text} />
        <Stat n={active.length} label={t('mp.stat.active')} color="#D97706" />
      </View>

    </ScrollView>
  );
}

// Мастердин панели: логотип, мастердин аккаунту, статистика, заказдар.
// Кирбесе — мастерлер үчүн кирүү (катталуу жок: аккаунтту админ гана түзөт).
export function MasterPanel() {
  const { t } = useT();
  const { ready, profile } = useAccount();
  if (!ready) return <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />;
  if (!profile) return <LoginForm masterOnly subtitle={t('mp.loginSub')} onDone={() => {}} />;
  return <Panel />;
}

const styles = StyleSheet.create({
  logo: { width: 200, height: 110 },
  profile: { flexDirection: 'row', gap: 14, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, borderWidth: 1, borderColor: colors.border },
  photo: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  meName: { fontSize: 19, fontWeight: '900', color: colors.text },
  pill: { fontSize: 12, fontWeight: '700', color: colors.text, backgroundColor: colors.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1.5, padding: 12, alignItems: 'center' },
  statN: { fontSize: 26, fontWeight: '900' },
  statL: { fontSize: 12, color: colors.muted, textAlign: 'center' },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, gap: 8, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  num: { fontSize: 16, fontWeight: '900', color: colors.text },
  badge: { color: '#fff', fontWeight: '800', fontSize: 12, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  date: { marginLeft: 'auto', color: colors.muted, fontSize: 12 },
  name: { fontWeight: '700', color: colors.text },
  phone: { color: colors.primary, fontWeight: '700' },
  text: { color: colors.text, fontSize: 14, lineHeight: 20 },
  muted: { color: colors.muted, fontSize: 13 },
  summary: { alignItems: 'center', gap: 2, marginTop: -6 },
  etaBox: { gap: 8, backgroundColor: '#F0FDF4', borderRadius: radius.md, padding: 12, borderWidth: 1.5, borderColor: colors.primary },
  block: { gap: 2, backgroundColor: colors.bg, borderRadius: radius.md, padding: 10, borderWidth: 1, borderColor: colors.border },
  blockLabel: { fontSize: 12, fontWeight: '800', color: colors.muted, textTransform: 'uppercase' },
  mapBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: '#2563EB', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginTop: 4 },
  action: { borderWidth: 1.5, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center' },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text, backgroundColor: colors.bg },
});
