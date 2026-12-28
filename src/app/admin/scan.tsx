import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { parseQr } from '../../components/admin/BikeQR';
import { QRScanner } from '../../components/admin/QRScanner';
import { BikeRepairForm, BikeRepairView } from '../../components/admin/BikeRepairForm';
import { RentReturnForm, ReturnReportView } from '../../components/admin/RentReturnForm';
import { Button, Card, Field } from '../../components/ui';
import { colors, radius } from '../../config/theme';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useContent } from '../../context/ContentContext';
import { RENT_MIN_DAYS, RentalBike } from '../../data/rentals';
import { BikeRepair, fetchBikeRepairs, partnerBikeId, RepairResult } from '../../lib/bikeRepairs';
import { fetchListing, Listing } from '../../lib/listings';
import { Booking, fetchListingBookings } from '../../lib/rentPickup';
import { EMPTY_EQUIPMENT, Equipment, fetchEquipment } from '../../lib/contentApi';
import { formatPrice } from '../../lib/format';
import { fetchRentRequests, RentRequest, ReturnResult } from '../../lib/rentRequests';
import { balanceOf, fmtSom } from '../../lib/wallet';

const norm = (s?: string) => (s ?? '').trim().toUpperCase();
// Ижара башталган күндөн бүгүнкү күнгө чейин канча күн (баштаган күнү акысыз)
const daysSince = (iso?: string) => (iso ? Math.max(0, Math.round((new Date(new Date().toDateString()).getTime() - new Date(new Date(iso).toDateString()).getTime()) / 86400000)) : 0);
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('ru-RU') : undefined);
const STATUS = { new: 'Өтүнмө', active: 'Ижарада', returned: 'Кайтарылды', rejected: 'Четке кагылды' } as const;

// QR сканер (админ гана): велосипеддеги Jorgoarenda QR'ин окуйт да, бардык маалыматты базадан көрсөтөт
export default function AdminScan() {
  const { rentals, saveRental } = useContent();
  // Точканын телефону: велосипед, кардар (кыскача) жана ремонт гана
  const isBranch = useAdminAuth().role === 'branch';
  const [repairs, setRepairs] = useState<BikeRepair[]>([]);
  const [repairing, setRepairing] = useState(false);
  const [repairDone, setRepairDone] = useState<RepairResult | null>(null);
  const [scanning, setScanning] = useState(true);
  const [manual, setManual] = useState('');
  const [bike, setBike] = useState<RentalBike | null>(null);
  const [eq, setEq] = useState<Equipment>(EMPTY_EQUIPMENT);
  const [rent, setRent] = useState<RentRequest | null>(null);
  const [history, setHistory] = useState<RentRequest[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [returning, setReturning] = useState(false);
  const [done, setDone] = useState<null | { name: string; days: number; res: ReturnResult }>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // Батарея скандалса
  const [bat, setBat] = useState<null | { no: string; on: { bike: RentalBike; slot: number }[]; rent: RentRequest | null; history: RentRequest[] }>(null);
  // Өнөктөштүн велосипеди скандалса
  const [pb, setPb] = useState<null | { listing: Listing; booking: Booking | null }>(null);
  const last = useRef('');

  const openPartner = async (listingId: string) => {
    setMsg(null);
    const l = await fetchListing(listingId).catch(() => null);
    if (!l || l.kind !== 'rent') {
      setMsg('Мындай өнөктөш велосипеди табылган жок');
      return;
    }
    setScanning(false);
    setBike(null);
    setBat(null);
    setRepairing(false);
    setRepairDone(null);
    setBalance(null);
    const bk = (await fetchListingBookings(l.id).catch(() => [] as Booking[])).find((b) => b.status === 'taken') ?? null;
    setPb({ listing: l, booking: bk });
    fetchBikeRepairs({ bikeId: partnerBikeId(l.id) }).then(setRepairs).catch(() => setRepairs([]));
    if (bk?.userId) balanceOf(bk.userId).then(setBalance).catch(() => setBalance(null));
  };

  const open = async (id: string, fresh?: RentalBike) => {
    const b = fresh ?? rentals.find((x) => x.id === id);
    if (!b) {
      setMsg(`Мындай велосипед табылган жок (ID: ${id})`);
      return;
    }
    setMsg(null);
    setBat(null);
    setDone(null);
    setRepairDone(null);
    setBike(b);
    setScanning(false);
    const [all, reqs] = await Promise.all([fetchEquipment().catch(() => ({}) as Record<string, Equipment>), fetchRentRequests().catch(() => [] as RentRequest[])]);
    setEq(all[b.id] ?? EMPTY_EQUIPMENT);
    const mine = reqs.filter((r) => r.bikeId === b.id).sort((x, y) => (y.startedAt ?? y.createdAt).localeCompare(x.startedAt ?? x.createdAt));
    const act = mine.find((r) => r.status === 'active') ?? null;
    setRent(act);
    setHistory(mine.filter((r) => r.status !== 'active'));
    setReturning(false);
    setRepairing(false);
    setBalance(null);
    fetchBikeRepairs({ bikeId: b.id }).then(setRepairs).catch(() => setRepairs([]));
    if (act?.userId) balanceOf(act.userId).then(setBalance).catch(() => setBalance(null));
  };

  const openBattery = async (raw: string) => {
    const no = norm(raw);
    setMsg(null);
    setScanning(false);
    const [all, reqs] = await Promise.all([fetchEquipment().catch(() => ({}) as Record<string, Equipment>), fetchRentRequests().catch(() => [] as RentRequest[])]);
    const on = rentals.flatMap((b) => {
      const e = all[b.id];
      if (!e) return [];
      return [e.battery1No, e.battery2No].map((x, i) => (norm(x) === no ? { bike: b, slot: i + 1 } : null)).filter((x): x is { bike: RentalBike; slot: number } => !!x);
    });
    const onIds = new Set(on.map((x) => x.bike.id));
    const used = reqs
      .filter((r) => norm(r.batteryNo) === no || (r.status === 'active' && onIds.has(r.bikeId)))
      .sort((x, y) => (y.startedAt ?? y.createdAt).localeCompare(x.startedAt ?? x.createdAt));
    setBat({ no, on, rent: used.find((r) => r.status === 'active') ?? null, history: used.filter((r) => r.status !== 'active') });
  };

  const onCode = (text: string) => {
    if (text === last.current) return;
    last.current = text;
    const q = parseQr(text);
    if (q?.kind === 'bike') open(q.id);
    else if (q?.kind === 'battery') openBattery(q.id);
    else if (q?.kind === 'partner') openPartner(q.id);
    else setMsg('Бул Jorgoarenda QR коду эмес');
  };

  // Кол менен: велосипеддин ID'си же батареянын номери
  const openManual = () => {
    const t = manual.trim();
    const q = parseQr(t);
    if (q) return q.kind === 'bike' ? open(q.id) : q.kind === 'partner' ? openPartner(q.id) : openBattery(q.id);
    if (rentals.some((b) => b.id === t)) return open(t);
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) return openPartner(t.toLowerCase());
    openBattery(t);
  };

  useEffect(() => {
    if (scanning) last.current = '';
  }, [scanning]);

  const again = () => {
    setPb(null);
    setBike(null);
    setBat(null);
    setDone(null);
    setReturning(false);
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
      {!bike && !bat && !pb && (
        <>
          <Text style={styles.hint}>Велосипеддеги же батареядагы Jorgoarenda QR'ин камерага тууралаңыз. Маалымат админге гана көрүнөт.</Text>
          <QRScanner onCode={onCode} active={scanning} />
          {msg && <Text style={{ color: colors.danger, textAlign: 'center', fontWeight: '600' }}>{msg}</Text>}
          <Card style={{ gap: 8 }}>
            <Field label="Же велосипеддин ID'си / батареянын номери" value={manual} onChangeText={setManual} placeholder="rent-... же B-007" autoCapitalize="none" />
            <Button title="Ачуу" icon="magnify" variant="outline" disabled={manual.trim().length < 3} onPress={openManual} />
          </Card>
        </>
      )}

      {pb && (
        <>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={styles.thumb}>
                {pb.listing.photos[0] ? <Image source={{ uri: pb.listing.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <MaterialCommunityIcons name="bicycle-electric" size={34} color={colors.primary} />}
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.name}>{pb.listing.title}</Text>
                <Text style={[styles.badge, pb.booking ? styles.busy : styles.free]}>{pb.booking ? 'Ижарада' : 'Бош'}</Text>
              </View>
            </View>
            {row('Ээси', 'Өнөктөш')}
            {row('Ээсинин телефону', pb.listing.phone)}
            {row('Баасы', `${formatPrice(pb.listing.price)}${pb.listing.period === 'day' ? ' / күн' : pb.listing.period === 'week' ? ' / жума' : pb.listing.period === 'month' ? ' / ай' : ''}`)}
            {pb.booking && row('Кардар', pb.booking.customerName)}
            {pb.booking && row('Кардардын телефону', pb.booking.customerPhone)}
            {pb.booking && row('Кардардын балансы', balance == null ? '…' : fmtSom(balance), balance != null && balance < 0)}
          </Card>

          {repairDone && (
            <Card style={{ gap: 4, backgroundColor: colors.primarySoft }}>
              <Text style={[styles.h, { color: colors.primary }]}>✅ Ремонт сакталды: {fmtSom(repairDone.total)}</Text>
              {repairDone.deducted > 0 && <Text style={{ fontWeight: '800', color: colors.danger }}>Өнөктөштүн кирешесинен кармалды: {fmtSom(repairDone.deducted)}</Text>}
              {(repairDone.paid > 0 || repairDone.debt > 0) && (
                <Text style={styles.small}>
                  Кардар төлөдү: {fmtSom(repairDone.paid)}
                  {repairDone.debt > 0 ? ` · Карызга жазылды: ${fmtSom(repairDone.debt)}` : ''}
                </Text>
              )}
            </Card>
          )}

          <Card style={{ gap: 10, borderWidth: repairing ? 2 : 0, borderColor: '#9A3412' }}>
            {!repairing ? (
              <>
                <Text style={styles.h}>🔧 Ремонт ({repairs.length})</Text>
                <Button title="Ремонт жазуу" icon="wrench" onPress={() => (setRepairDone(null), setRepairing(true))} />
                {repairs.length === 0 && <Text style={styles.hint}>Бул велосипед мурун ремонттолгон эмес</Text>}
                {repairs.map((x) => (
                  <BikeRepairView key={x.id} r={x} />
                ))}
              </>
            ) : (
              <BikeRepairForm
                bike={{ id: partnerBikeId(pb.listing.id), name: pb.listing.title, listingId: pb.listing.id, ownerId: pb.listing.userId }}
                rent={pb.booking ? { name: pb.booking.customerName || 'Кардар', userId: pb.booking.userId } : null}
                balance={balance}
                onCancel={() => setRepairing(false)}
                onDone={async (res) => {
                  await openPartner(pb.listing.id);
                  setRepairDone(res);
                }}
              />
            )}
          </Card>
          <Button title="Кийинки велосипедди скандоо" icon="qrcode-scan" onPress={again} />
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

          {done && (
            <Card style={{ gap: 6, backgroundColor: colors.primarySoft }}>
              <Text style={[styles.h, { color: colors.primary }]}>✅ Кабыл алынды: {done.name}</Text>
              <Text style={styles.small}>
                Айдады: {done.days} күн · Балансынан алынды: {fmtSom(done.res.charged)}
                {done.res.debt > 0 ? ` · Карыз болгон: ${fmtSom(done.res.debt)} · Алынды: ${fmtSom(done.res.paid)}` : ''}
              </Text>
              {done.res.balance != null && (
                <Text style={{ fontWeight: '900', fontSize: 16, color: done.res.balance < 0 ? colors.danger : colors.success }}>
                  {done.res.balance < 0 ? `Карызы калды: ${fmtSom(-done.res.balance)}` : `Балансында калды: ${fmtSom(done.res.balance)}`}
                </Text>
              )}
              <Text style={styles.small}>Фото отчет жана баары төмөнкү «Ижара тарыхында» сакталды.</Text>
            </Card>
          )}

          {repairDone && (
            <Card style={{ gap: 4, backgroundColor: colors.primarySoft }}>
              <Text style={[styles.h, { color: colors.primary }]}>✅ Ремонт сакталды: {fmtSom(repairDone.total)}</Text>
              {(repairDone.paid > 0 || repairDone.debt > 0) && (
                <Text style={styles.small}>
                  Кардар төлөдү: {fmtSom(repairDone.paid)}
                  {repairDone.debt > 0 ? ` · Карызга жазылды: ${fmtSom(repairDone.debt)}` : ''}
                </Text>
              )}
              {repairDone.balance != null && (
                <Text style={{ fontWeight: '900', color: repairDone.balance < 0 ? colors.danger : colors.success }}>Кардардын балансы: {fmtSom(repairDone.balance)}</Text>
              )}
            </Card>
          )}

          {isBranch && rent && (
            <Card style={{ gap: 8 }}>
              <Text style={styles.h}>Азыр ижарада</Text>
              {row('Кардар', rent.name)}
              {row('Телефон', rent.phone)}
              {row('Балансы', balance == null ? (rent.userId ? '…' : 'аккаунтсуз') : fmtSom(balance), balance != null && balance < 0)}
            </Card>
          )}

          <Card style={{ gap: 10, borderWidth: repairing ? 2 : 0, borderColor: '#9A3412' }}>
            {!repairing ? (
              <>
                <Text style={styles.h}>🔧 Ремонт ({repairs.length})</Text>
                <Button
                  title="Ремонт жазуу"
                  icon="wrench"
                  onPress={() => {
                    setRepairDone(null);
                    setRepairing(true);
                  }}
                />
                {repairs.length === 0 && <Text style={styles.hint}>Бул велосипед мурун ремонттолгон эмес</Text>}
                {repairs.map((x) => (
                  <BikeRepairView key={x.id} r={x} />
                ))}
              </>
            ) : (
              <BikeRepairForm
                bike={bike}
                rent={rent}
                balance={balance}
                onCancel={() => setRepairing(false)}
                onDone={async (res) => {
                  await open(bike.id, bike);
                  setRepairDone(res);
                }}
              />
            )}
          </Card>

          {!isBranch && rent && (() => {
            const days = daysSince(rent.startedAt);
            const daily = rent.dailyPrice ?? 0;
            const charged = rent.chargedDays ?? 0;
            const unpaid = Math.max(0, days - charged);
            const restMin = rent.billing ? Math.max(0, RENT_MIN_DAYS - Math.max(charged, days)) : 0;
            const debt = balance != null && balance < 0 ? -balance : 0;
            return (
              <Card style={{ gap: 8, borderWidth: 2, borderColor: debt > 0 ? colors.danger : colors.primary }}>
                <Text style={styles.h}>🔁 Тапшыруу — эсеп</Text>
                <View style={styles.big}>
                  <View style={styles.bigItem}>
                    <Text style={styles.bigNum}>{days}</Text>
                    <Text style={styles.bigLbl}>күн айдады</Text>
                  </View>
                  <View style={styles.bigItem}>
                    <Text style={[styles.bigNum, { color: debt > 0 ? colors.danger : colors.success }]}>{balance == null ? '—' : debt > 0 ? fmtSom(debt) : '0'}</Text>
                    <Text style={styles.bigLbl}>карыз</Text>
                  </View>
                </View>
                {row('Мөөнөт', rent.startedAt ? `${day(rent.startedAt)} → бүгүн` : null)}
                {row('Күнүнө', daily ? fmtSom(daily) : null)}
                {row('Балансынан алынды', daily ? `${fmtSom(charged * daily)} (${charged} күн)` : null)}
                {unpaid > 0 && daily ? row('Алына элек', `${fmtSom(unpaid * daily)} (${unpaid} күн)`, true) : null}
                {restMin > 0 && daily ? row(`Минимум ${RENT_MIN_DAYS} күнгө чейин`, `${fmtSom(restMin * daily)} (${restMin} күн)`, true) : null}
                {row('Балансы', balance == null ? (rent.userId ? '…' : 'аккаунтсуз') : fmtSom(balance))}
                {balance != null && daily ? row('Тапшырганда карыз (зыянсыз)', fmtSom(Math.max(0, -(balance - (unpaid + restMin) * daily))), true) : null}
                {row('Төлөнгөн күнгө чейин', day(rent.paidUntil))}
                {row('Депозит (колго)', rent.deposit ? fmtSom(rent.deposit) : null)}
                {!returning ? (
                  <Button title="Велосипедди кабыл алуу" icon="keyboard-return" onPress={() => setReturning(true)} />
                ) : (
                  <RentReturnForm
                    r={rent}
                    balance={balance}
                    onCancel={() => setReturning(false)}
                    onDone={async (res) => {
                      const info = { name: rent.name, days, res };
                      // Велосипед бошоду (серверде триггер да ушундай кылат) — тизмени жаңыртабыз
                      const freed = { ...bike, available: true };
                      await saveRental(freed).catch(() => {});
                      await open(bike.id, freed);
                      setDone(info);
                    }}
                  />
                )}
              </Card>
            );
          })()}

          {!isBranch && rent && (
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

          {!isBranch && <Card style={{ gap: 10 }}>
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
                  <ReturnReportView r={r} />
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
          </Card>}

          <Button title="Кийинки велосипедди скандоо" icon="qrcode-scan" onPress={again} />
        </>
      )}
      {bat && (
        <>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={styles.thumb}>
                <MaterialCommunityIcons name="battery-charging-high" size={36} color={colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.name}>Батарея {bat.no}</Text>
                <Text style={[styles.badge, bat.rent ? styles.busy : styles.free]}>{bat.rent ? 'Ижарада' : bat.on.length ? 'Велосипедде' : 'Велосипедге коюлган эмес'}</Text>
              </View>
            </View>
            {bat.on.length === 0 && <Text style={styles.hint}>Бул номер эч бир велосипеддин карточкасында жок. «Велосипеддер» барагынан велосипедге батарея номерин жазыңыз.</Text>}
            {bat.on.map(({ bike: b, slot }) => (
              <View key={b.id + slot} style={styles.kv}>
                <Text style={styles.k}>{slot}-батарея</Text>
                <Text style={[styles.link, { fontSize: 14 }]} onPress={() => open(b.id)}>
                  {b.name} ›
                </Text>
              </View>
            ))}
            {bat.on.length > 1 && <Text style={{ color: colors.danger, fontWeight: '700' }}>⚠️ Бул номер {bat.on.length} велосипедде жазылып калыптыр — текшериңиз.</Text>}
          </Card>

          {bat.rent && (
            <Card style={{ gap: 8 }}>
              <Text style={styles.h}>Азыр кимде</Text>
              {row('Кардар', bat.rent.name)}
              {row('Телефон', bat.rent.phone)}
              {row('Велосипед', bat.rent.bikeName)}
              {row('Келишим №', bat.rent.contractNo)}
              {row('Башталган', day(bat.rent.startedAt))}
              {row('Төлөнгөн күнгө чейин', day(bat.rent.paidUntil))}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="Келишим" icon="file-document" variant="outline" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/admin/contract/[id]', params: { id: bat.rent!.id } })} />
                {!!bat.rent.userId && <Button title="Кардар" icon="account" variant="outline" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/admin/customer/[id]', params: { id: bat.rent!.userId! } })} />}
              </View>
            </Card>
          )}

          <Card style={{ gap: 10 }}>
            <Text style={styles.h}>Батареянын тарыхы ({bat.history.length})</Text>
            {bat.history.length === 0 && <Text style={styles.hint}>Мурунку ижараларда бул батарея жазылган эмес</Text>}
            {bat.history.map((r) => (
              <View key={r.id} style={styles.hist}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ fontWeight: '800', color: colors.text, flex: 1 }}>{r.name || 'Кардар'}</Text>
                  <Text style={[styles.badge, r.status === 'returned' ? styles.free : styles.gray]}>{STATUS[r.status]}</Text>
                </View>
                <Text style={styles.small}>
                  {[r.bikeName, r.contractNo ? `Келишим №${r.contractNo}` : '', r.startedAt ? `${day(r.startedAt)} → ${day(r.returnedAt) ?? '…'}` : ''].filter(Boolean).join(' · ')}
                </Text>
                {r.batterySwapped && <Text style={[styles.small, { color: '#92400E', fontWeight: '700' }]}>🔄 Кайтарганда батарея алмашкан</Text>}
                {!!r.returnNote && <Text style={styles.small}>📝 {r.returnNote}</Text>}
                <ReturnReportView r={r} />
              </View>
            ))}
          </Card>

          <Button title="Кийинкисин скандоо" icon="qrcode-scan" onPress={again} />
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
  big: { flexDirection: 'row', gap: 10 },
  bigItem: { flex: 1, alignItems: 'center', backgroundColor: colors.bg, borderRadius: radius.md, paddingVertical: 12 },
  bigNum: { fontSize: 26, fontWeight: '900', color: colors.text },
  bigLbl: { fontSize: 12, color: colors.muted },
  hist: { gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  small: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  k: { color: colors.muted, fontSize: 14 },
  v: { color: colors.text, fontSize: 14, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
});
