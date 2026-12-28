import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { parseBikeQr } from '../../components/admin/BikeQR';
import { QRScanner } from '../../components/admin/QRScanner';
import { Button, Card, Field } from '../../components/ui';
import { colors, radius } from '../../config/theme';
import { useContent } from '../../context/ContentContext';
import { RentalBike } from '../../data/rentals';
import { EMPTY_EQUIPMENT, Equipment, fetchEquipment } from '../../lib/contentApi';
import { formatPrice } from '../../lib/format';
import { fetchRentRequests, RentRequest } from '../../lib/rentRequests';

const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('ru-RU') : undefined);
const STATUS = { new: 'Өтүнмө', active: 'Ижарада', returned: 'Кайтарылды', rejected: 'Четке кагылды' } as const;

// QR сканер (админ гана): велосипеддеги Jorgoarenda QR'ин окуйт да, бардык маалыматты базадан көрсөтөт
export default function AdminScan() {
  const { rentals } = useContent();
  const [scanning, setScanning] = useState(true);
  const [manual, setManual] = useState('');
  const [bike, setBike] = useState<RentalBike | null>(null);
  const [eq, setEq] = useState<Equipment>(EMPTY_EQUIPMENT);
  const [rent, setRent] = useState<RentRequest | null>(null);
  const [history, setHistory] = useState<RentRequest[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const last = useRef('');

  const open = async (id: string) => {
    const b = rentals.find((x) => x.id === id);
    if (!b) {
      setMsg(`Мындай велосипед табылган жок (ID: ${id})`);
      return;
    }
    setMsg(null);
    setBike(b);
    setScanning(false);
    const [all, reqs] = await Promise.all([fetchEquipment().catch(() => ({}) as Record<string, Equipment>), fetchRentRequests().catch(() => [] as RentRequest[])]);
    setEq(all[b.id] ?? EMPTY_EQUIPMENT);
    const mine = reqs.filter((r) => r.bikeId === b.id).sort((x, y) => (y.startedAt ?? y.createdAt).localeCompare(x.startedAt ?? x.createdAt));
    setRent(mine.find((r) => r.status === 'active') ?? null);
    setHistory(mine.filter((r) => r.status !== 'active'));
  };

  const onCode = (text: string) => {
    if (text === last.current) return;
    last.current = text;
    const id = parseBikeQr(text);
    if (id) open(id);
    else setMsg('Бул Jorgoarenda QR коду эмес');
  };

  useEffect(() => {
    if (scanning) last.current = '';
  }, [scanning]);

  const again = () => {
    setBike(null);
    setRent(null);
    setHistory([]);
    setScanning(true);
  };

  const row = (k: string, v?: string | number | null, warn?: boolean) =>
    v ? (
      <View style={styles.kv} key={k}>
        <Text style={styles.k}>{k}</Text>
        <Text style={[styles.v, warn && { color: '#92400E' }]} selectable>
          {String(v)}
        </Text>
      </View>
    ) : null;

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      {!bike && (
        <>
          <Text style={styles.hint}>Велосипеддеги Jorgoarenda QR'ин камерага тууралаңыз. Маалымат админге гана көрүнөт.</Text>
          <QRScanner onCode={onCode} active={scanning} />
          {msg && <Text style={{ color: colors.danger, textAlign: 'center', fontWeight: '600' }}>{msg}</Text>}
          <Card style={{ gap: 8 }}>
            <Field label="Же велосипеддин ID'си" value={manual} onChangeText={setManual} placeholder="rent-..." autoCapitalize="none" />
            <Button title="Ачуу" icon="magnify" variant="outline" disabled={manual.trim().length < 3} onPress={() => open(parseBikeQr(manual) ?? manual.trim())} />
          </Card>
        </>
      )}

      {bike && (
        <>
          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={styles.thumb}>
                {bike.imageUrl ? <Image source={{ uri: bike.imageUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <MaterialCommunityIcons name="bicycle-electric" size={34} color={colors.primary} />}
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.name}>{bike.name}</Text>
                <Text style={[styles.badge, rent ? styles.busy : bike.available ? styles.free : styles.busy]}>{rent ? 'Ижарада' : bike.available ? 'Бош' : 'Ижарада'}</Text>
              </View>
            </View>
            {row('ID', bike.id)}
            {row('Жумасына', bike.priceWeek ? formatPrice(bike.priceWeek) : null)}
            {row('Айына', bike.priceMonth ? formatPrice(bike.priceMonth) : null)}
            {row('Күрөө', bike.deposit ? formatPrice(bike.deposit) : null)}
            {row('GPS', eq.gpsNo, true)}
            {row('1-батарея', eq.battery1No, true)}
            {row('2-батарея', eq.battery2No, true)}
            {(bike.specs ?? []).map(([k, v]) => row(k, v))}
            {!!bike.description && <Text style={styles.hint}>{bike.description}</Text>}
          </Card>

          {rent && (
            <Card style={{ gap: 8 }}>
              <Text style={styles.h}>Азыр ижарада</Text>
              {row('Кардар', rent.name)}
              {row('Телефон', rent.phone)}
              {row('Паспорт', rent.passport)}
              {row('Келишим №', rent.contractNo)}
              {row('Башталган', day(rent.startedAt))}
              {row('Төлөнгөн күнгө чейин', day(rent.paidUntil))}
              {row('Күнүнө', rent.dailyPrice ? formatPrice(rent.dailyPrice) : null)}
              {row('Батарея (келишимде)', rent.batteryNo, true)}
              {row('Күрөө', rent.deposit ? formatPrice(rent.deposit) : null)}
              {row('Күрөөгө калтырган', rent.collateral)}
              {row('Комплект', rent.kit?.length ? rent.kit.join(', ') : null)}
              {row('Бергендеги абалы', rent.handoverDefects === 'scratches' ? 'Чийиктер бар' : rent.handoverDefects === 'none' ? 'Кемчилиги жок' : null)}
              {row('Эскертүү', rent.handoverNote)}
              {row('Берген кызматкер', rent.staffName)}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="Келишим" icon="file-document" variant="outline" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/admin/contract/[id]', params: { id: rent.id } })} />
                {!!rent.userId && <Button title="Кардар" icon="account" variant="outline" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/admin/customer/[id]', params: { id: rent.userId! } })} />}
              </View>
            </Card>
          )}

          <Card style={{ gap: 10 }}>
            <Text style={styles.h}>Ижара тарыхы ({history.length})</Text>
            {history.length === 0 && <Text style={styles.hint}>Бул велосипед мурун ижарага берилген эмес</Text>}
            {history.map((r) => {
              const dmg = (r.dmgElectronics ?? 0) + (r.dmgMechanics ?? 0) + (r.dmgLost ?? 0);
              return (
                <View key={r.id} style={styles.hist}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={{ fontWeight: '800', color: colors.text, flex: 1 }}>{r.name || 'Кардар'}</Text>
                    <Text style={[styles.badge, r.status === 'returned' ? styles.free : styles.gray]}>{STATUS[r.status]}</Text>
                  </View>
                  <Text style={styles.small}>
                    {[r.phone, r.contractNo ? `Келишим №${r.contractNo}` : '', r.startedAt ? `${day(r.startedAt)} → ${day(r.returnedAt) ?? '…'}` : `Өтүнмө: ${day(r.createdAt)}`].filter(Boolean).join(' · ')}
                  </Text>
                  {r.status === 'returned' && (
                    <Text style={[styles.small, dmg > 0 && { color: colors.danger, fontWeight: '700' }]}>
                      {dmg > 0
                        ? `Зыян: ${formatPrice(r.damageCharged ?? dmg)} (электр. ${r.dmgElectronics ?? 0}, механ. ${r.dmgMechanics ?? 0}, жоготуу ${r.dmgLost ?? 0})`
                        : 'Кайтарганда зыян жок'}
                      {r.batterySwapped ? ' · батарея алмашкан' : ''}
                    </Text>
                  )}
                  {!!r.returnNote && <Text style={styles.small}>📝 {r.returnNote}</Text>}
                  <View style={{ flexDirection: 'row', gap: 14 }}>
                    {!!r.contractNo && (
                      <Text style={styles.link} onPress={() => router.push({ pathname: '/admin/contract/[id]', params: { id: r.id } })}>
                        Келишим
                      </Text>
                    )}
                    {!!r.userId && (
                      <Text style={styles.link} onPress={() => router.push({ pathname: '/admin/customer/[id]', params: { id: r.userId! } })}>
                        Кардардын профили
                      </Text>
                    )}
                  </View>
                </View>
              );
            })}
          </Card>

          <Button title="Кийинки велосипедди скандоо" icon="qrcode-scan" onPress={again} />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 12, paddingBottom: 48, width: '100%', maxWidth: 640, alignSelf: 'center' },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  h: { fontSize: 16, fontWeight: '800', color: colors.text },
  thumb: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  name: { fontSize: 18, fontWeight: '800', color: colors.text },
  badge: { alignSelf: 'flex-start', fontSize: 12, fontWeight: '800', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  free: { backgroundColor: colors.primarySoft, color: colors.primary },
  busy: { backgroundColor: '#FEF3C7', color: '#92400E' },
  gray: { backgroundColor: '#F1F5F9', color: '#475569' },
  hist: { gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  small: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  k: { color: colors.muted, fontSize: 14 },
  v: { color: colors.text, fontSize: 14, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
});
