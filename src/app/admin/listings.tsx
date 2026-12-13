import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Card, Chip } from '../../components/ui';
import { colors, radius } from '../../config/theme';
import { formatPrice } from '../../lib/format';
import { Booking, fetchListingBookings } from '../../lib/rentPickup';
import { cityOf, deleteListing, fetchAllListings, fetchListingGps, getListingSettings, Listing, ListingSettings, ListingStatus, saveListingSettings, setListingStatus } from '../../lib/listings';

const LABEL: Record<ListingStatus, string> = { pending: '⏳ Текшерүүдө', active: '🟢 Сатыкта', sold: '✅ Сатылды', hidden: '🙈 Жашырылган', rejected: '❌ Четке кагылды' };
const FILTERS: (ListingStatus | 'all')[] = ['pending', 'active', 'sold', 'hidden', 'rejected', 'all'];

// Админ: кардарлардын «велосипедимди сатам» жарыялары — акысыз/акылуу, текшерүү, ырастоо
export default function AdminListings() {
  const [cfg, setCfg] = useState<ListingSettings | null>(null);
  const [feeText, setFeeText] = useState('');
  const [list, setList] = useState<Listing[] | null>(null);
  const [filter, setFilter] = useState<ListingStatus | 'all'>('pending');
  const [msg, setMsg] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(() => {
    fetchAllListings()
      .then(setList)
      .catch((e) => {
        setList([]);
        const m = e instanceof Error ? e.message : String(e);
        setMsg(m.includes('listings') ? 'SQL 037 иштетиле элек — 037_listings.sql иштетиңиз.' : m);
      });
  }, []);
  useEffect(() => {
    getListingSettings()
      .then((c) => {
        setCfg(c);
        setFeeText(String(c.fee));
      })
      .catch(() => {});
    load();
  }, [load]);

  const save = async (next: ListingSettings) => {
    setCfg(next);
    setMsg(null);
    try {
      await saveListingSettings(next);
      setMsg('Сакталды ✅');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Ката кетти');
    }
  };
  const act = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Ката кетти');
    }
    load();
  };

  const count = (s: ListingStatus) => (list ?? []).filter((l) => l.status === s).length;
  const shown = (list ?? []).filter((l) => filter === 'all' || l.status === filter);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
      <Card style={{ gap: 12 }}>
        <Text style={styles.h}>Жөндөөлөр</Text>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Жарыя берүү акысыз</Text>
            <Text style={styles.sub}>{cfg?.free ? 'Азыр кардарлар акысыз жарыя берет.' : `Ар бир жарыя үчүн ${cfg?.fee ?? 0} сом балансынан алынат.`}</Text>
          </View>
          <Switch value={!!cfg?.free} disabled={!cfg} onValueChange={(v) => { if (cfg) save({ ...cfg, free: v }); }} trackColor={{ true: colors.success, false: colors.border }} />
        </View>
        {cfg && !cfg.free && (
          <View style={styles.row}>
            <Text style={[styles.label, { flex: 1 }]}>Жарыянын баасы, сом</Text>
            <TextInput value={feeText} onChangeText={(v) => setFeeText(v.replace(/\D/g, ''))} keyboardType="number-pad" style={styles.fee} />
            <Pressable onPress={() => save({ ...cfg, fee: parseInt(feeText, 10) || 0 })} style={styles.saveBtn} accessibilityRole="button">
              <Text style={{ color: '#fff', fontWeight: '800' }}>Сактоо</Text>
            </Pressable>
          </View>
        )}
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Партнерлордун ижара жарыялары: адегенде админ текшерет</Text>
            <Text style={styles.sub}>{cfg?.rentModeration ? 'Ижарага берем деген жарыя сиз ырастагандан кийин чыгат.' : 'Ижара жарыясы дароо чыгат.'}</Text>
          </View>
          <Switch value={!!cfg?.rentModeration} disabled={!cfg} onValueChange={(v) => { if (cfg) save({ ...cfg, rentModeration: v }); }} trackColor={{ true: colors.success, false: colors.border }} />
        </View>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Сатуу жарыялары: адегенде админ текшерет</Text>
            <Text style={styles.sub}>{cfg?.moderation ? 'Жаңы жарыя сиз ырастагандан кийин чыгат.' : 'Жарыя дароо чыгат (кийин жашырсаңыз болот).'}</Text>
          </View>
          <Switch value={!!cfg?.moderation} disabled={!cfg} onValueChange={(v) => { if (cfg) save({ ...cfg, moderation: v }); }} trackColor={{ true: colors.success, false: colors.border }} />
        </View>
        {!!msg && <Text style={{ color: msg.includes('✅') ? colors.success : colors.danger, fontWeight: '700' }}>{msg}</Text>}
      </Card>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {FILTERS.map((f) => (
          <Chip key={f} label={f === 'all' ? `Баары (${list?.length ?? 0})` : `${LABEL[f]} (${count(f)})`} active={filter === f} onPress={() => setFilter(f)} />
        ))}
      </ScrollView>

      {list === null ? (
        <ActivityIndicator color={colors.primary} />
      ) : shown.length === 0 ? (
        <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 20 }}>Бул бөлүмдө жарыя жок.</Text>
      ) : (
        shown.map((l) => (
          <Card key={l.id} style={{ gap: 10 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {l.photos.map((u) => (
                <Pressable key={u} onPress={() => Linking.openURL(u).catch(() => {})}>
                  <Image source={{ uri: u }} resizeMethod="resize" style={styles.ph} />
                </Pressable>
              ))}
              {!!l.video && (
                <Pressable style={[styles.ph, styles.vid]} onPress={() => Linking.openURL(l.video!).catch(() => {})}>
                  <MaterialCommunityIcons name="play-circle" size={34} color="#fff" />
                  <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>Видео</Text>
                </Pressable>
              )}
            </ScrollView>
            <View style={styles.row}>
              <Text style={{ flex: 1, fontSize: 16, fontWeight: '900', color: colors.text }}>{l.kind === 'rent' ? '🔑 Ижарага: ' : '🏷 Сатуу: '}{l.title}</Text>
              <Text style={{ fontSize: 16, fontWeight: '900', color: colors.primary }}>{formatPrice(l.price)}{l.kind === 'rent' && l.period ? ` / ${l.period === 'day' ? 'күн' : l.period === 'week' ? 'жума' : 'ай'}` : ''}</Text>
            </View>
            {!!l.description && <Text style={{ color: colors.text }}>{l.description}</Text>}
            <Text style={styles.sub}>
              {LABEL[l.status]} · 📍 {cityOf(l)} · 📞 {l.phone} · {new Date(l.createdAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
              {l.fee ? ` · акы ${l.fee} сом` : ''}
            </Text>
            {l.kind === 'rent' && <AdminGps listingId={l.id} />}
            {l.kind === 'rent' && <AdminBookings listingId={l.id} />}
            {l.status === 'pending' && (
              <TextInput
                value={notes[l.id] ?? ''}
                onChangeText={(v) => setNotes((n) => ({ ...n, [l.id]: v }))}
                placeholder="Четке каксаңыз — себеби (кардарга көрүнөт)"
                placeholderTextColor={colors.muted}
                style={styles.note}
              />
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {l.status !== 'active' && l.status !== 'sold' && <Btn color={colors.success} title="✅ Ырастоо" onPress={() => act(() => setListingStatus(l.id, 'active'))} />}
              {l.status === 'pending' && <Btn color={colors.danger} title="❌ Четке кагуу" onPress={() => act(() => setListingStatus(l.id, 'rejected', notes[l.id] ?? ''))} />}
              {l.status === 'active' && <Btn color="#475569" title="🙈 Жашыруу" onPress={() => act(() => setListingStatus(l.id, 'hidden'))} />}
              <Btn color="#991B1B" title="🗑 Өчүрүү" onPress={() => act(() => deleteListing(l.id))} />
            </View>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

// GPS трекердин номери (ээси жазган; туура эмес болсо Jorgo жоопкерчилик албайт)
function AdminGps({ listingId }: { listingId: string }) {
  const [gps, setGps] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    fetchListingGps(listingId).then(setGps).catch(() => setGps(null));
  }, [listingId]);
  if (gps === undefined) return null;
  return <Text style={{ fontWeight: '800', color: gps ? colors.text : colors.danger }}>📡 GPS: {gps || 'жок'}</Text>;
}

const BST: Record<Booking['status'], string> = { requested: '⏳ Күтүүдө', taken: '🚲 Ижарада', returned: '🏁 Кайтарылды', refused: '🙅 Баш тартты', cancelled: '❌ Жокко чыгарылды' };

// Ижара жарыясын ким брондоду. Кардардын паспорту / селфиси — админде гана (партнерге көрүнбөйт).
function AdminBookings({ listingId }: { listingId: string }) {
  const [list, setList] = useState<Booking[] | null>(null);
  useEffect(() => {
    fetchListingBookings(listingId).then(setList).catch(() => setList([]));
  }, [listingId]);
  if (!list?.length) return null;
  return (
    <View style={styles.bk}>
      <Text style={{ fontWeight: '900', color: colors.text }}>🔑 Брондоолор ({list.length})</Text>
      {list.map((b) => (
        <Pressable key={b.id} style={styles.row} onPress={() => router.push({ pathname: '/admin/customer/[id]', params: { id: b.userId } })} accessibilityRole="button">
          <MaterialCommunityIcons name="card-account-details-outline" size={20} color={colors.primary} />
          <Text style={{ flex: 1, color: colors.text, fontWeight: '700' }}>{b.customerName || 'Кардар'}</Text>
          <Text style={styles.sub}>{BST[b.status]}</Text>
          <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12.5 }}>Документтер ›</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Btn({ title, color, onPress }: { title: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.btn, { backgroundColor: color }]} accessibilityRole="button">
      <Text style={{ color: '#fff', fontWeight: '800' }}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 17, fontWeight: '900', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { fontSize: 15, fontWeight: '800', color: colors.text },
  sub: { fontSize: 12.5, color: colors.muted, marginTop: 2 },
  fee: { width: 90, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 8, fontSize: 16, color: colors.text, backgroundColor: '#fff' },
  saveBtn: { backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10 },
  ph: { width: 96, height: 96, borderRadius: 12, backgroundColor: colors.bg },
  vid: { backgroundColor: '#111827', alignItems: 'center', justifyContent: 'center' },
  note: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, color: colors.text, backgroundColor: '#fff' },
  btn: { borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10 },
  bk: { gap: 8, backgroundColor: colors.bg, borderRadius: radius.md, padding: 10 },
});
