import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { PartnerBikeQRCard } from '../../../components/admin/BikeQR';
import { PartnerBankCard } from '../../../components/rent/PartnerBankCard';
import { PartnerReportView } from '../../../components/rent/PartnerReportView';
import { Button, Card } from '../../../components/ui';
import { colors, radius } from '../../../config/theme';
import { addPayout, bankLabel, fetchPartnerReport, PartnerBank, PartnerReport, partnerDue } from '../../../lib/partnerEarnings';
import { fmtSom, pickReceipt, Receipt } from '../../../lib/wallet';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const lastWeek = () => {
  const now = new Date();
  const mon = new Date(now);
  mon.setDate(now.getDate() - ((now.getDay() + 6) % 7) - 7);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return { from: iso(mon), to: iso(sun) };
};

// Админ: бир партнердун отчету + төлөм кошуу (которгондун скриншоту менен)
export default function AdminPartner() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [r, setR] = useState<PartnerReport | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [shot, setShot] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [bank, setBank] = useState<PartnerBank | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const wk = lastWeek();

  const load = useCallback(() => {
    fetchPartnerReport(String(id)).then(setR).catch((e) => setMsg(e instanceof Error ? e.message : String(e)));
  }, [id]);
  useEffect(load, [load]);
  const due = r ? partnerDue(r) : 0;

  const save = async () => {
    const a = parseInt(amount, 10) || 0;
    if (a <= 0) return setMsg('Сумманы жазыңыз');
    if (!shot) return setMsg('Которгондун скриншотун кошуңуз');
    setBusy(true);
    setMsg(null);
    try {
      await addPayout({ ownerId: String(id), amount: a, screenshot: shot.path, note: note.trim(), from: wk.from, to: wk.to });
      setAmount('');
      setNote('');
      setShot(null);
      setMsg('Төлөм кошулду ✅ Партнерге билдирме кетти.');
      load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Ката');
    }
    setBusy(false);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
      <Stack.Screen options={{ title: 'Партнердун эсеби' }} />
      <PartnerBankCard ownerId={String(id)} admin onLoaded={setBank} />
      {!!r?.bikes.length && (
        <Card style={{ gap: 10 }}>
          <Text style={styles.h}>🏷 Велосипеддердин QR'и</Text>
          <Text style={styles.sub}>Точкада ремонттоо үчүн. «Ээси төлөйт» деп жазылган ремонт ушул партнердун кирешесинен кармалат.</Text>
          {r.bikes.map((b) => (
            <View key={b.listingId} style={{ gap: 8 }}>
              <Pressable onPress={() => setQr(qr === b.listingId ? null : b.listingId)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityRole="button">
                <Text style={{ flex: 1, fontWeight: '800', color: colors.text }}>{b.title}</Text>
                <Text style={{ color: colors.primary, fontWeight: '800' }}>{qr === b.listingId ? 'Жабуу' : 'QR көрсөтүү'}</Text>
              </Pressable>
              {qr === b.listingId && <PartnerBikeQRCard listingId={b.listingId} title={b.title} />}
            </View>
          ))}
        </Card>
      )}
      <Card style={{ gap: 10, borderWidth: 1.5, borderColor: '#BFDBFE' }}>
        <Text style={styles.h}>💸 Төлөм кошуу</Text>
        <Text style={styles.sub}>
          Партнерге акча которгондон кийин сумманы жана скриншотун кошуңуз — ал «Менин кирешем» бөлүмүндө көрөт. Мезгил: {wk.from.slice(8)}.{wk.from.slice(5, 7)}–{wk.to.slice(8)}.{wk.to.slice(5, 7)}
          {due > 0 ? ` · калды ${fmtSom(due)}` : ''}
        </Text>
        <Text style={styles.sub}>
          Кардарлар акчаны Jorgo'нун банкына төлөйт (аны «Баланс жана выезд акысы» → «Реквизит» бөлүмүндө өзүңүз коёсуз). Партнерге анын үлүшүн төмөнкү банкка которосуз.
        </Text>
        <View style={[styles.dest, !bank && { borderColor: '#F59E0B', backgroundColor: '#FFFBEB' }]}>
          {bank ? (
            <Text style={{ color: colors.text, fontWeight: '700' }}>
              Которуу: <Text style={{ color: colors.primary, fontWeight: '900' }}>{bankLabel(bank)}</Text>
              {bank.bank !== 'cash' ? ` · ${bank.account} · ${bank.holder}` : ''}
            </Text>
          ) : (
            <Text style={{ color: '#92400E', fontWeight: '700' }}>⚠️ Партнердун банк реквизити жок — жогоруда кошуңуз же партнерден сураңыз.</Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, ''))} placeholder={due > 0 ? String(due) : 'Сумма, сом'} placeholderTextColor={colors.muted} keyboardType="number-pad" style={[styles.input, { flex: 1 }]} />
          {due > 0 && (
            <Pressable style={styles.chip} onPress={() => setAmount(String(due))} accessibilityRole="button">
              <Text style={{ color: colors.primary, fontWeight: '800' }}>Баарын</Text>
            </Pressable>
          )}
        </View>
        <TextInput value={note} onChangeText={setNote} placeholder="Эскертүү (милдеттүү эмес)" placeholderTextColor={colors.muted} style={styles.input} maxLength={300} />
        {shot ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Image source={{ uri: shot.preview }} style={{ width: 60, height: 80, borderRadius: 8 }} />
            <Text style={{ flex: 1, color: colors.success, fontWeight: '700' }}>Скриншот кошулду ✅</Text>
            <Pressable onPress={() => setShot(null)} accessibilityRole="button">
              <Text style={{ color: colors.danger, fontWeight: '800' }}>Алып салуу</Text>
            </Pressable>
          </View>
        ) : (
          <Button
            title="Которгондун скриншотун кошуу"
            icon="image-plus"
            variant="outline"
            onPress={async () => {
              try {
                const s = await pickReceipt(String(id));
                if (s) setShot(s);
              } catch (e) {
                setMsg(e instanceof Error ? e.message : 'Ката');
              }
            }}
          />
        )}
        {busy ? <ActivityIndicator color={colors.primary} /> : <Button title="Төлөмдү сактоо" icon="cash-check" onPress={save} disabled={!amount || !shot} />}
        {!!msg && <Text style={{ color: msg.includes('✅') ? colors.success : colors.danger, fontWeight: '700' }}>{msg}</Text>}
      </Card>
      {r ? <PartnerReportView r={r} /> : <ActivityIndicator color={colors.primary} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 16, fontWeight: '900', color: colors.text },
  sub: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text, backgroundColor: '#fff' },
  dest: { borderWidth: 1.5, borderColor: '#BBF7D0', backgroundColor: '#F0FDF4', borderRadius: radius.md, padding: 10 },
  chip: { borderWidth: 1.5, borderColor: colors.primary, borderRadius: radius.md, paddingHorizontal: 12, justifyContent: 'center' },
});
