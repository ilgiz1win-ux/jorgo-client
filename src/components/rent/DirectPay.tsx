import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { useAccount } from '../../context/AccountContext';
import { docUrl } from '../../lib/account';
import { decidePayment, fetchPayInfo, fetchPayments, LPayment, PayInfo, sendPayment } from '../../lib/partnerPlans';
import type { Booking } from '../../lib/rentPickup';
import { fmtSom, pickReceipt, Receipt } from '../../lib/wallet';
import { Button, Card, Field } from '../ui';

const STATUS: Record<LPayment['status'], { t: string; c: string }> = {
  sent: { t: '⏳ Текшерилүүдө', c: '#B45309' },
  confirmed: { t: '✅ Кабыл алынды', c: colors.success },
  rejected: { t: '⚠️ Табылган жок', c: colors.danger },
};
const fmtDate = (iso: string) => new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// Жабык скриншот: басканда чоң ачылат
function Shot({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    docUrl(path).then(setUrl).catch(() => {});
  }, [path]);
  if (!url) return <ActivityIndicator color={colors.primary} />;
  return (
    <Pressable onPress={() => Linking.openURL(url).catch(() => {})} accessibilityRole="imagebutton" accessibilityLabel="Скриншот">
      <Image source={{ uri: url }} style={styles.shot} resizeMode="cover" />
    </Pressable>
  );
}

// Ижарачы: партнерге түз төлөө — реквизит / QR, «Төлөдүм» + скриншот, жөнөткөн төлөмдөрү
export function RenterDirectPay({ booking }: { booking: Booking }) {
  const { profile } = useAccount();
  const [info, setInfo] = useState<PayInfo | null>(null);
  const [pays, setPays] = useState<LPayment[]>([]);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [shot, setShot] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchPayInfo(booking.id).then(setInfo).catch(() => {});
    fetchPayments(booking.id).then(setPays).catch(() => {});
  }, [booking.id]);
  useEffect(load, [load]);

  if (!info || info.mode !== 'direct') return null;
  const daily = info.dailyPrice ?? booking.dailyPrice ?? 0;
  const sum = parseInt(amount.replace(/\D/g, ''), 10) || 0;

  const pick = async () => {
    if (!profile) return;
    setMsg(null);
    try {
      const r = await pickReceipt(profile.id);
      if (r) setShot(r);
    } catch {
      setMsg('Скриншот жүктөлгөн жок. Кайра аракет кылыңыз.');
    }
  };
  const send = async () => {
    if (!shot || sum < 1) return;
    setBusy(true);
    setMsg(null);
    try {
      await sendPayment(booking, sum, shot.path, note);
      setOpen(false);
      setShot(null);
      setAmount('');
      setNote('');
      setMsg('✅ Жөнөтүлдү. Велосипеддин ээси текшерип, ырастайт.');
      load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Ката');
    }
    setBusy(false);
  };

  return (
    <Card style={{ gap: 10, borderWidth: 1.5, borderColor: '#BFDBFE', backgroundColor: '#EFF6FF' }}>
      <Text style={styles.h}>💳 Ижара акысын ээсине түз төлөйсүз</Text>
      <Text style={styles.line}>
        Күнүнө <Text style={styles.b}>{fmtSom(daily)}</Text>. Төлөгөндөн кийин скриншотун ушул жерден жөнөтүңүз — ээси текшерип ырастайт.
      </Text>
      <View style={styles.req}>
        {!!info.bank && <Text style={styles.b}>{info.bank}</Text>}
        {!!info.account && <Text selectable style={styles.acc}>{info.account}</Text>}
        {!!info.holder && <Text style={styles.line}>Алуучу: {info.holder}</Text>}
        {!!info.qrUrl && <Image source={{ uri: info.qrUrl }} style={styles.qr} resizeMode="contain" accessibilityLabel="Төлөм QR коду" />}
      </View>
      {(info.sent ?? 0) > 0 && (
        <Text style={styles.line}>
          Жөнөткөнүңүз: <Text style={styles.b}>{fmtSom(info.sent ?? 0)}</Text> · ырасталганы: <Text style={[styles.b, { color: colors.success }]}>{fmtSom(info.confirmed ?? 0)}</Text>
        </Text>
      )}

      {open ? (
        <View style={{ gap: 8 }}>
          <Field label="Канча төлөдүңүз (сом)" value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, '').slice(0, 7))} keyboardType="number-pad" placeholder={String(daily || '')} />
          <Field label="Түшүндүрмө (милдеттүү эмес)" value={note} onChangeText={setNote} placeholder="Мисалы: 3 күн үчүн" maxLength={300} />
          {shot ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Image source={{ uri: shot.preview }} style={styles.thumb} />
              <Pressable onPress={pick} accessibilityRole="button">
                <Text style={styles.link}>Башка скриншот</Text>
              </Pressable>
            </View>
          ) : (
            <Button title="Скриншот тандоо" icon="image-plus" variant="outline" onPress={pick} />
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Жок" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
            <Button title={busy ? 'Жөнөтүлүүдө…' : 'Жөнөтүү'} icon="send" onPress={send} disabled={busy || !shot || sum < 1} style={{ flex: 2 }} />
          </View>
        </View>
      ) : (
        <Button title="Төлөдүм — скриншот жөнөтүү" icon="cash-check" onPress={() => { setOpen(true); setMsg(null); setAmount(daily ? String(daily) : ''); }} />
      )}
      {!!msg && <Text style={{ fontWeight: '700', color: msg.startsWith('✅') ? colors.success : colors.danger }}>{msg}</Text>}

      {pays.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={styles.b}>Менин төлөмдөрүм</Text>
          {pays.map((p) => (
            <View key={p.id} style={styles.row}>
              <Text style={[styles.line, { flex: 1 }]}>
                {fmtDate(p.createdAt)} · <Text style={styles.b}>{fmtSom(p.amount)}</Text>
                {p.ownerNote ? ` · «${p.ownerNote}»` : ''}
              </Text>
              <Text style={{ fontWeight: '800', color: STATUS[p.status].c, fontSize: 12.5 }}>{STATUS[p.status].t}</Text>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

// Ээси: ижарачы жөнөткөн төлөмдөр (скриншот) — «Алдым ✅» / «Келген жок»
export function OwnerPayments({ bookingId }: { bookingId: string }) {
  const [pays, setPays] = useState<LPayment[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    fetchPayments(bookingId).then(setPays).catch(() => setPays([]));
  }, [bookingId]);
  useEffect(load, [load]);
  if (!pays) return <ActivityIndicator color={colors.primary} />;
  const confirmed = pays.filter((p) => p.status === 'confirmed').reduce((s, p) => s + p.amount, 0);
  const decide = async (id: string, ok: boolean) => {
    setBusy(id);
    setErr(null);
    try {
      await decidePayment(id, ok);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ката');
    }
    setBusy(null);
    load();
  };
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.b}>
        💸 Ижарачынын төлөмдөрү {pays.length ? `· ырасталганы ${fmtSom(confirmed)}` : ''}
      </Text>
      {pays.length === 0 && <Text style={styles.muted}>Азырынча скриншот жөнөтө элек.</Text>}
      {pays.map((p) => (
        <View key={p.id} style={styles.pay}>
          <Shot path={p.screenshot} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.b, { fontSize: 16 }]}>{fmtSom(p.amount)}</Text>
            <Text style={styles.muted}>{fmtDate(p.createdAt)}</Text>
            {!!p.note && <Text style={styles.line}>«{p.note}»</Text>}
            {p.status === 'sent' ? (
              busy === p.id ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Button title="Алдым ✅" onPress={() => decide(p.id, true)} style={{ flex: 1 }} />
                  <Button title="Келген жок" variant="outline" onPress={() => decide(p.id, false)} style={{ flex: 1 }} />
                </View>
              )
            ) : (
              <Text style={{ fontWeight: '800', color: STATUS[p.status].c }}>{STATUS[p.status].t}</Text>
            )}
          </View>
        </View>
      ))}
      {!!err && <Text style={{ color: colors.danger, fontWeight: '700' }}>{err}</Text>}
    </View>
  );
}

// Кичинекей белги: бул велосипеддин акысы ээсине түз төлөнөт
export function DirectPayBadge() {
  return (
    <View style={styles.badge}>
      <MaterialCommunityIcons name="bank-transfer" size={18} color="#1E3A8A" />
      <Text style={{ flex: 1, color: '#1E3A8A', fontSize: 13, lineHeight: 19 }}>
        Акы велосипеддин ээсине түз төлөнөт (банк / QR). Брондоо үчүн Jorgo балансы керек эмес.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 16, fontWeight: '900', color: colors.text },
  b: { fontWeight: '900', color: colors.text },
  line: { color: colors.text, lineHeight: 20 },
  muted: { color: colors.muted, fontSize: 13 },
  link: { color: colors.primary, fontWeight: '800' },
  acc: { fontSize: 20, fontWeight: '900', color: colors.primary, letterSpacing: 0.5 },
  req: { backgroundColor: '#fff', borderRadius: radius.md, padding: 12, gap: 4, alignItems: 'center' },
  qr: { width: 210, height: 210, marginTop: 6 },
  thumb: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.bg },
  shot: { width: 84, height: 120, borderRadius: radius.md, backgroundColor: colors.bg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pay: { flexDirection: 'row', gap: 10, backgroundColor: colors.bg, borderRadius: radius.md, padding: 8 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#EFF6FF', borderRadius: radius.md, padding: 10 },
});
