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

// QR сканер (админ гана): велосипеддеги Jorgoarenda QR'ин окуйт да, бардык маалыматты базадан көрсөтөт
export default function AdminScan() {
  const { rentals } = useContent();
  const [scanning, setScanning] = useState(true);
  const [manual, setManual] = useState('');
  const [bike, setBike] = useState<RentalBike | null>(null);
  const [eq, setEq] = useState<Equipment>(EMPTY_EQUIPMENT);
  const [rent, setRent] = useState<RentRequest | null>(null);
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
    setRent(reqs.find((r) => r.bikeId === b.id && r.status === 'active') ?? null);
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
              {row('Башталган', rent.startedAt ? new Date(rent.startedAt).toLocaleDateString('ru-RU') : null)}
              {row('Төлөнгөн күнгө чейин', rent.paidUntil)}
              <Button title="Келишимди ачуу" icon="file-document" variant="outline" onPress={() => router.push({ pathname: '/admin/contract/[id]', params: { id: rent.id } })} />
            </Card>
          )}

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
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  k: { color: colors.muted, fontSize: 14 },
  v: { color: colors.text, fontSize: 14, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
});
