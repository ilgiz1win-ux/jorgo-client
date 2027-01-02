import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { pickPhotos, uploadListingMedia } from '../../lib/listings';
import { getPartnerBank, PartnerBank, PayMode, savePartnerBank } from '../../lib/partnerEarnings';
import { buyPlan, fetchPlanStatus, planPrice, PlanPeriod, PlanStatus } from '../../lib/partnerPlans';
import { fmtSom, myBalance } from '../../lib/wallet';
import { Button, Card, Chip } from '../ui';

const d = (iso: string) => new Date(iso).toLocaleDateString('ru-RU');

// Партнердун велосипед лимити: 10 акысыз, андан ашыгына кошумча орун (Jorgo балансынан)
export function PartnerPlanCard() {
  const [st, setSt] = useState<PlanStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [slots, setSlots] = useState(1);
  const [period, setPeriod] = useState<PlanPeriod>('month');
  const [bal, setBal] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchPlanStatus().then(setSt).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    myBalance().then(setBal).catch(() => {});
  }, []);
  useEffect(load, [load]);

  if (err) return <Text style={{ color: colors.danger }}>{err}</Text>;
  if (!st) return <ActivityIndicator color={colors.primary} />;
  const total = planPrice(st, slots, period);
  const low = bal !== null && bal < total;
  const full = st.used >= st.limit;
  const pct = st.limit ? Math.min(1, st.used / st.limit) : 1;
  const live = st.plans.filter((p) => Date.parse(p.endsAt) > Date.now());
  const yearSave = st.monthPrice * 12 - st.yearPrice;

  const buy = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await buyPlan(slots, period);
      setOpen(false);
      setMsg(`✅ ${slots} кошумча орун ачылды`);
      load();
    } catch (e) {
      setMsg(e instanceof Error && e.message === 'low_balance' ? 'Балансыңызда акча жетпейт — адегенде толуктаңыз.' : e instanceof Error ? e.message : 'Ката');
    }
    setBusy(false);
  };

  return (
    <Card style={[{ gap: 10 }, full && { borderWidth: 1.5, borderColor: '#F59E0B' }]}>
      <Text style={styles.h}>🚲 Велосипед орундары</Text>
      <Text style={styles.line}>
        <Text style={styles.big}>{st.used}</Text> / {st.limit} колдонулду · {st.freeBikes} акысыз{st.paidSlots ? ` + ${st.paidSlots} кошумча` : ''}
      </Text>
      <View style={styles.bar}>
        <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: full ? '#F59E0B' : colors.success }]} />
      </View>
      <Text style={styles.muted}>
        {st.freeBikes} велосипедге чейин акысыз. Андан ашыгы: ар бир кошумча велосипедге айына {fmtSom(st.monthPrice)} же жылына {fmtSom(st.yearPrice)}
        {yearSave > 0 ? ` (жылдыгы ${fmtSom(yearSave)} арзан)` : ''}.
      </Text>
      {live.map((p) => (
        <Text key={p.id} style={styles.line}>
          ✅ +{p.slots} орун · {d(p.endsAt)} чейин
        </Text>
      ))}

      {open ? (
        <View style={styles.buy}>
          <Text style={styles.b}>Канча кошумча орун?</Text>
          <View style={styles.row}>
            <Pressable onPress={() => setSlots(Math.max(1, slots - 1))} style={styles.step} accessibilityLabel="Азайтуу">
              <Text style={styles.stepT}>−</Text>
            </Pressable>
            <Text style={styles.big}>{slots}</Text>
            <Pressable onPress={() => setSlots(Math.min(500, slots + 1))} style={styles.step} accessibilityLabel="Көбөйтүү">
              <Text style={styles.stepT}>+</Text>
            </Pressable>
          </View>
          <View style={styles.row}>
            <Chip label={`1 ай · ${fmtSom(st.monthPrice)}`} active={period === 'month'} onPress={() => setPeriod('month')} />
            <Chip label={`1 жыл · ${fmtSom(st.yearPrice)}`} active={period === 'year'} onPress={() => setPeriod('year')} />
          </View>
          <Text style={styles.line}>
            Жалпы: <Text style={styles.big}>{fmtSom(total)}</Text> · Jorgo балансыңыздан алынат{bal !== null ? ` (балансыңыз ${fmtSom(bal)})` : ''}
          </Text>
          {low && <Button title="Балансты толуктоо" icon="wallet-plus" variant="outline" onPress={() => router.push('/wallet')} />}
          <View style={styles.row}>
            <Button title="Жок" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
            <Button title={busy ? '…' : 'Төлөө жана ачуу'} icon="check" onPress={buy} disabled={busy || low} style={{ flex: 2 }} />
          </View>
        </View>
      ) : (
        <Button title={live.length ? 'Дагы орун алуу / узартуу' : 'Кошумча орун алуу'} icon="plus-circle" variant={full ? 'primary' : 'outline'} onPress={() => { setOpen(true); setMsg(null); }} />
      )}
      {!!msg && <Text style={{ fontWeight: '700', color: msg.startsWith('✅') ? colors.success : colors.danger }}>{msg}</Text>}
    </Card>
  );
}

// Партнер: ижарачы кантип төлөйт — Jorgo аркылуу же мага түз (банк / QR + скриншот)
export function PartnerPayModeCard({ ownerId }: { ownerId: string }) {
  const [b, setB] = useState<PartnerBank | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    getPartnerBank(ownerId).then(setB).catch(() => setB(null));
  }, [ownerId]);
  useEffect(load, [load]);
  if (b === undefined) return <ActivityIndicator color={colors.primary} />;
  const mode: PayMode = b?.payMode ?? 'jorgo';

  // Реквизитти жанындагы карточкада өзгөртсө да эскиси үстүнө жазылбасын — ар дайым жаңысын окуйбуз
  const save = async (patch: Partial<PartnerBank>) => {
    setBusy(true);
    setMsg(null);
    try {
      const cur = await getPartnerBank(ownerId);
      if (!cur || (patch.payMode === 'direct' && cur.bank === 'cash')) {
        setMsg('Адегенде жогоруда банк реквизитиңизди жазыңыз (накталай эмес).');
        setBusy(false);
        return;
      }
      await savePartnerBank(ownerId, { ...cur, ...patch });
      setMsg('✅ Сакталды');
      load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Ката');
    }
    setBusy(false);
  };
  const uploadQr = async () => {
    const [m] = await pickPhotos(1);
    if (!m) return;
    setBusy(true);
    try {
      const url = await uploadListingMedia(ownerId, m);
      await save({ qrUrl: url });
    } catch {
      setMsg('QR жүктөлгөн жок');
      setBusy(false);
    }
  };

  const Opt = ({ k, title, sub }: { k: PayMode; title: string; sub: string }) => (
    <Pressable
      onPress={() => k !== mode && save({ payMode: k })}
      style={[styles.opt, mode === k && styles.optOn]}
      accessibilityRole="radio"
      accessibilityState={{ checked: mode === k }}
    >
      <Text style={[styles.b, mode === k && { color: colors.primary }]}>{mode === k ? '🔘' : '⚪️'} {title}</Text>
      <Text style={styles.muted}>{sub}</Text>
    </Pressable>
  );

  return (
    <Card style={{ gap: 10 }}>
      <Text style={styles.h}>💳 Ижарачы кантип төлөйт?</Text>
      <Opt k="direct" title="Мага түз" sub="Ижарачы сиздин банкка / QR'га төлөп, скриншотун колдонмодо сизге жөнөтөт. Сиз «Алдым ✅» деп ырастайсыз. Jorgo үлүш албайт." />
      <Opt k="jorgo" title="Jorgo аркылуу" sub="Акы ижарачынын Jorgo балансынан күн сайын алынат. Jorgo үлүшүн кармап, калганын сизге которот." />
      {mode === 'direct' && b && (
        <View style={{ gap: 8, alignItems: 'center' }}>
          {b.qrUrl ? <Image source={{ uri: b.qrUrl }} style={styles.qr} resizeMode="contain" /> : <Text style={styles.muted}>Банктын QR кодун кошсоңуз, ижарачыга төлөө оңой болот.</Text>}
          <View style={styles.row}>
            <Button title={b.qrUrl ? 'QR алмаштыруу' : 'QR кошуу'} icon="qrcode-plus" variant="outline" onPress={uploadQr} disabled={busy} />
            {!!b.qrUrl && <Button title="Өчүрүү" variant="outline" onPress={() => save({ qrUrl: '' })} disabled={busy} />}
          </View>
        </View>
      )}
      {busy && <ActivityIndicator color={colors.primary} />}
      {!!msg && <Text style={{ fontWeight: '700', color: msg.startsWith('✅') ? colors.success : colors.danger }}>{msg}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 16, fontWeight: '900', color: colors.text },
  b: { fontWeight: '900', color: colors.text },
  big: { fontSize: 20, fontWeight: '900', color: colors.text },
  line: { color: colors.text, lineHeight: 20 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.bg, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  buy: { gap: 10, backgroundColor: colors.bg, borderRadius: radius.md, padding: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  step: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  stepT: { fontSize: 24, fontWeight: '900', color: colors.primary },
  opt: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md, padding: 12, gap: 4 },
  optOn: { borderColor: colors.primary, backgroundColor: '#F0FDF4' },
  qr: { width: 180, height: 180 },
});
