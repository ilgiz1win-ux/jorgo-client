import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { RENT_MIN_DAYS } from '../../data/rentals';
import { pickAndUploadPrivate } from '../../lib/account';
import { DEBT_METHODS, DebtMethod, debtMethodLabel, RentRequest, ReturnResult, returnRentFull } from '../../lib/rentRequests';
import { balanceOf, fmtSom } from '../../lib/wallet';
import { DocImage } from '../account/DocImage';
import { Button, Chip, Field } from '../ui';

// Фото отчеттун орундары: биринчи экөө милдеттүү
const SHOTS = ['Алды', 'Арты', 'Сол капталы', 'Оң капталы', 'Батарея / дисплей', 'Зыян (болсо)'];
const MIN_PHOTOS = 2;

// Сүрөт тандоо: телефондо — камера, вебде — файл
function PhotoSlot({ label, path, busy, onPick, required }: { label: string; path?: string; busy: boolean; onPick: () => void; required?: boolean }) {
  return (
    <Pressable onPress={onPick} disabled={busy} style={[styles.slot, !path && required && { borderColor: colors.danger }]}>
      {path ? <DocImage path={path} style={StyleSheet.absoluteFill} /> : busy ? <ActivityIndicator color={colors.primary} /> : <MaterialCommunityIcons name="camera-plus" size={24} color={colors.muted} />}
      <View style={styles.slotLbl}>
        <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }} numberOfLines={1}>
          {path ? '✓ ' : required ? '* ' : ''}
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

// Велосипед кайтарылды: абалы жана зыян (электроника 50%, механика 100%, жоголгон 100%, батарея акысыз)
export function RentReturnForm({ r, onDone, onCancel, balance: initBalance }: { r: RentRequest; onDone: (res: ReturnResult) => void; onCancel: () => void; balance?: number | null }) {
  const { email } = useAdminAuth();
  const [balance, setBalance] = useState<number | null>(initBalance ?? null);
  const [photos, setPhotos] = useState<(string | undefined)[]>([]);
  const [uploading, setUploading] = useState<number | null>(null);
  const [method, setMethod] = useState<DebtMethod | null>(null);
  const [paid, setPaid] = useState('');
  const [receipt, setReceipt] = useState<string | undefined>();
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [staff, setStaff] = useState(email ?? '');
  const [askDebt, setAskDebt] = useState(false);
  const [paidEdited, setPaidEdited] = useState(false);
  useEffect(() => {
    if (r.userId) balanceOf(r.userId).then(setBalance).catch(() => {});
  }, [r.userId]);
  const source = Platform.OS === 'web' ? 'library' : 'camera';
  const pickShot = async (i: number) => {
    setUploading(i);
    setErr(null);
    try {
      const p = await pickAndUploadPrivate(`returns/${r.id}/${i + 1}`, source, null);
      if (p) setPhotos((l) => Object.assign([...l], { [i]: p }));
    } catch (e) {
      setErr(e instanceof Error && e.message === 'camera' ? 'Камерага уруксат жок' : 'Сүрөт жүктөлгөн жок: ' + (e instanceof Error ? e.message : ''));
    }
    setUploading(null);
  };
  const pickReceipt = async () => {
    setReceiptBusy(true);
    try {
      const p = await pickAndUploadPrivate(`returns/${r.id}/receipt`, 'library', null);
      if (p) setReceipt(p);
    } catch (e) {
      setErr('Чек жүктөлгөн жок: ' + (e instanceof Error ? e.message : ''));
    }
    setReceiptBusy(false);
  };
  const [el, setEl] = useState('');
  const [mech, setMech] = useState('');
  const [lost, setLost] = useState('');
  const [battery, setBattery] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const n = (v: string) => Math.max(0, parseInt(v.replace(/\D/g, ''), 10) || 0);
  // Келишимдеги прайс (4.1): басса механика суммасына жана эскертүүгө кошулат
  const PRICE: [string, number][] = [
    ['Прокол', 300],
    ['Восьмерка (дөңгөлөк ийилген)', 1500],
    ['Переключатель сынган', 600],
    ['Отургуч (седло) айрылган', 1000],
    ['Кулпу / фара жоголду', 1000],
  ];
  const addPrice = (name: string, sum: number) => {
    setMech(String(n(mech) + sum));
    setNote((x) => (x ? `${x}, ${name}` : name));
  };
  // Сервер кабыл алууда: бүгүнкү күнгө чейинки акыны алат, анан минимум 7 күнгө чейин толуктайт
  const daysNow = r.startedAt ? Math.max(0, Math.round((new Date(new Date().toDateString()).getTime() - new Date(new Date(r.startedAt).toDateString()).getTime()) / 86400000)) : 0;
  const charged = r.chargedDays ?? 0;
  const unpaidDays = r.billing ? Math.max(0, daysNow - charged) : 0;
  const restDays = r.billing ? Math.max(0, RENT_MIN_DAYS - Math.max(charged, daysNow)) : 0;
  const rest = (unpaidDays + restDays) * (r.dailyPrice ?? 0);
  const dmg = Math.round(n(el) * 0.5) + n(mech) + n(lost);
  // Кабыл алгандан кийин күтүлгөн карыз (сервер так эсептейт)
  const debt = balance != null ? Math.max(0, -(balance - rest - dmg)) : 0;
  const showDebt = !!r.userId && (debt > 0 || askDebt);
  useEffect(() => {
    if (!paidEdited) setPaid(debt > 0 ? String(debt) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debt]);
  const shots = photos.filter(Boolean) as string[];
  const needReceipt = !!DEBT_METHODS.find((m) => m.id === method)?.receipt;
  const missing = [
    shots.length < MIN_PHOTOS ? `фото отчет (кеминде ${MIN_PHOTOS})` : '',
    showDebt && !method ? 'карыз алындыбы — жооп' : '',
    showDebt && method && method !== 'unpaid' && n(paid) <= 0 ? 'карыздын суммасы' : '',
    showDebt && needReceipt && !receipt ? 'которуунун чеги (скриншот)' : '',
    staff.trim().length < 2 ? 'ким кабыл алды' : '',
  ].filter(Boolean);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await returnRentFull(
        r.id,
        { electronics: n(el), mechanics: n(mech), lost: n(lost), battery, note: note.trim() },
        { photos: shots, staff: staff.trim(), debtMethod: method ?? undefined, debtPaid: method && method !== 'unpaid' ? n(paid) : 0, debtReceipt: receipt },
      );
      onDone(res);
    } catch (e) {
      const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
      if (/debt_answer_required|debt_amount_required/.test(m)) {
        setAskDebt(true);
        if (r.userId) balanceOf(r.userId).then(setBalance).catch(() => {});
        setErr('Карыз чыкты — карызды алдыңызбы, жооп бериңиз.');
      } else if (/receipt_required/.test(m)) setErr('Которуунун чегин (скриншот) тиркеңиз.');
      else if (/photos_required/.test(m)) setErr(`Фото отчет керек: кеминде ${MIN_PHOTOS} сүрөт.`);
      else if (/admin_rent_return_full|schema cache/.test(m)) setErr('SQL иштетиле элек (044_admin_roles.sql).');
      else if (/rent admin only/.test(m)) setErr('Бул ижара админине же башкы админге гана.');
      else setErr(m);
    }
    setBusy(false);
  };
  return (
    <View style={styles.payBox}>
      <Text style={{ fontWeight: '900', color: colors.text, fontSize: 15 }}>📸 Фото отчет</Text>
      <Text style={styles.rowLabel}>Велосипедди ар тараптан тартыңыз. * белгилүүлөрсүз кабыл алынбайт.</Text>
      <View style={styles.slots}>
        {SHOTS.map((label, i) => (
          <PhotoSlot key={label} label={label} path={photos[i]} busy={uploading === i} required={i < MIN_PHOTOS} onPick={() => pickShot(i)} />
        ))}
      </View>
      <Text style={{ fontWeight: '900', color: colors.text, fontSize: 15, marginTop: 4 }}>🔧 Кандай абалда алып келди?</Text>
      <Field label="Электроника бузулду — баасы (кардар 50% төлөйт)" value={el} onChangeText={setEl} keyboardType="number-pad" placeholder="0" />
      <Text style={styles.rowLabel}>Прайс (басса кошулат):</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {PRICE.map(([name, sum]) => (
          <Chip key={name} label={`${name} · ${sum}`} active={false} onPress={() => addPrice(name, sum)} />
        ))}
      </View>
      <Field label="Механика бузулду — баасы (кардар толук төлөйт)" value={mech} onChangeText={setMech} keyboardType="number-pad" placeholder="0" />
      <Field label={`Жоголду — баасы (толук)${r.bikeValue ? ` · велосипед ${fmtSom(r.bikeValue)}` : ''}`} value={lost} onChangeText={setLost} keyboardType="number-pad" placeholder="0" />
      <View style={styles.verifyRow}>
        <MaterialCommunityIcons name="battery-sync" size={18} color={colors.primary} />
        <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>Батарея алмаштырылды (акысыз)</Text>
        <Switch value={battery} onValueChange={setBattery} trackColor={{ true: colors.primary, false: colors.border }} />
      </View>
      <Field label="Эскертүү" value={note} onChangeText={setNote} placeholder="Мисалы: арткы тормоз сынган" />
      <View style={{ gap: 2, backgroundColor: colors.bg, borderRadius: radius.md, padding: 10 }}>
        {unpaidDays > 0 && <Text style={{ color: colors.text }}>Алына элек {unpaidDays} күн × {fmtSom(r.dailyPrice ?? 0)} = <Text style={{ fontWeight: '800' }}>{fmtSom(unpaidDays * (r.dailyPrice ?? 0))}</Text></Text>}
        {restDays > 0 && <Text style={{ color: colors.text }}>Минимум {RENT_MIN_DAYS} күн: дагы {restDays} күн × {fmtSom(r.dailyPrice ?? 0)} = <Text style={{ fontWeight: '800' }}>{fmtSom(restDays * (r.dailyPrice ?? 0))}</Text></Text>}
        {dmg > 0 && <Text style={{ color: colors.text }}>Зыян: <Text style={{ fontWeight: '800' }}>{fmtSom(dmg)}</Text></Text>}
        <Text style={{ color: colors.danger, fontWeight: '800' }}>Балансынан алынат: {fmtSom(rest + dmg)}</Text>
        {balance != null && (
          <Text style={{ color: balance - rest - dmg < 0 ? colors.danger : colors.success, fontWeight: '900', fontSize: 15 }}>
            {balance - rest - dmg < 0 ? `Карыз калат: ${fmtSom(-(balance - rest - dmg))}` : `Балансында калат: ${fmtSom(balance - rest - dmg)}`}
          </Text>
        )}
        {!!r.deposit && <Text style={{ color: colors.muted, fontSize: 12 }}>Депозит {fmtSom(r.deposit)} — колго берилген. Велосипед бузулбаса кайтарылат; зыян болсо ошондон кармаса болот (4.3).</Text>}
      </View>
      {showDebt && (
        <View style={styles.debtBox}>
          <Text style={{ fontWeight: '900', color: colors.danger, fontSize: 15 }}>💰 Карыз: {fmtSom(debt)}. Карызды алдыңызбы? Кайда которду?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {DEBT_METHODS.map((m) => (
              <Chip key={m.id} label={m.label} active={method === m.id} onPress={() => setMethod(m.id)} />
            ))}
          </View>
          {method && method !== 'unpaid' && <Field label="Канча алдыңыз, сом" value={paid} onChangeText={(v) => (setPaidEdited(true), setPaid(v))} keyboardType="number-pad" placeholder={String(debt)} />}
          {method && method !== 'unpaid' && n(paid) > 0 && n(paid) < debt && <Text style={{ color: '#92400E', fontWeight: '700' }}>Карыз калат: {fmtSom(debt - n(paid))}</Text>}
          {needReceipt && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <PhotoSlot label="Чек / скриншот" path={receipt} busy={receiptBusy} required onPick={pickReceipt} />
              <Text style={[styles.rowLabel, { flex: 1 }]}>Которуунун чегин (скриншот) тиркеңиз — тарыхта сакталат.</Text>
            </View>
          )}
          {method === 'unpaid' && <Text style={{ color: colors.danger, fontWeight: '700' }}>Карыз кардардын балансында калат ({fmtSom(debt)}).</Text>}
        </View>
      )}
      <Field label="Ким кабыл алды *" value={staff} onChangeText={setStaff} placeholder="Кызматкердин аты" />
      {missing.length > 0 && <Text style={{ color: '#92400E', fontSize: 13 }}>Толтуруңуз: {missing.join(', ')}</Text>}
      {err && <Text style={{ color: colors.danger, fontWeight: '600' }}>{err}</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Жокко чыгаруу" variant="outline" style={{ flex: 1 }} onPress={onCancel} />
        <Button title="Кабыл алдым" icon="check" style={{ flex: 1 }} disabled={busy || missing.length > 0 || uploading !== null} onPress={save} />
      </View>
    </View>
  );
}

// Тарыхта: кабыл алуунун отчету — ким кабыл алды, карыз, фото отчет, чек
export function ReturnReportView({ r }: { r: RentRequest }) {
  if (r.status !== 'returned') return null;
  const photos = r.returnPhotos ?? [];
  const has = photos.length > 0 || !!r.returnStaff || (r.debtBefore ?? 0) > 0;
  if (!has) return null;
  return (
    <View style={{ gap: 4 }}>
      {!!r.returnStaff && <Text style={styles.rep}>👤 Кабыл алган: <Text style={{ fontWeight: '700', color: colors.text }}>{r.returnStaff}</Text></Text>}
      {(r.debtBefore ?? 0) > 0 && (
        <Text style={[styles.rep, { color: r.debtMethod === 'unpaid' || (r.debtPaid ?? 0) < (r.debtBefore ?? 0) ? colors.danger : colors.success, fontWeight: '700' }]}>
          💰 Карыз {fmtSom(r.debtBefore ?? 0)} — {r.debtMethod === 'unpaid' ? 'төлөнгөн жок' : `алынды ${fmtSom(r.debtPaid ?? 0)} (${debtMethodLabel(r.debtMethod)})`}
        </Text>
      )}
      {r.balanceAfter != null && <Text style={styles.rep}>Кабыл алгандан кийинки баланс: {fmtSom(r.balanceAfter)}</Text>}
      {(photos.length > 0 || !!r.debtReceipt) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {photos.map((p) => (
            <View key={p} style={styles.thumb}>
              <DocImage path={p} style={StyleSheet.absoluteFill} />
            </View>
          ))}
          {!!r.debtReceipt && (
            <View style={[styles.thumb, { borderColor: colors.primary, borderWidth: 2 }]}>
              <DocImage path={r.debtReceipt} style={StyleSheet.absoluteFill} />
              <View style={styles.slotLbl}>
                <Text style={{ color: '#fff', fontSize: 9, fontWeight: '700' }}>Чек</Text>
              </View>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rep: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  thumb: { width: 56, height: 56, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.bg },
  payBox: { gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  rowLabel: { color: colors.muted, fontSize: 13 },
  verifyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: { width: 100, height: 100, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.border, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  slotLbl: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15,23,42,0.7)', paddingHorizontal: 4, paddingVertical: 3 },
  debtBox: { gap: 8, backgroundColor: '#FEF2F2', borderRadius: radius.md, padding: 10, borderWidth: 1, borderColor: '#FECACA' },
});
