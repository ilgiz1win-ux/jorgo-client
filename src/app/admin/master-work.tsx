import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MasterPayEdit, MasterPayView } from '../../components/admin/MasterPayBox';
import { ScreenLinks } from '../../components/admin/ScreenLinks';
import { ReadyList } from '../../components/master/ReadyList';
import { ShiftCalendar } from '../../components/master/ShiftCalendar';
import { DayJobs } from '../../components/master/MasterJobs';
import { daySum, fetchJobs, MasterJob } from '../../lib/masterJobs';
import { Button, Card, Chip } from '../../components/ui';
import { colors, radius } from '../../config/theme';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useContent } from '../../context/ContentContext';
import type { Master } from '../../data/content';
import { BikeRepair, fetchBikeRepairs } from '../../lib/bikeRepairs';
import { formatPrice } from '../../lib/format';
import { WorkSum, addPayout, bishkekDay, deletePayout, fetchMasterPays, fetchPayouts, fetchShifts, MasterPay, MasterPayout, MasterShift, payOf, saveMasterPay, shiftsOfDay, shiftsText, workOf } from '../../lib/masterWork';

const PERIODS = [
  { id: 'day', label: 'Бүгүн', days: 0 },
  { id: 'week', label: '7 күн', days: 6 },
  { id: 'month', label: '30 күн', days: 29 },
] as const;
type PeriodId = (typeof PERIODS)[number]['id'];
const dayMinus = (n: number) => bishkekDay(new Date(Date.now() - n * 86400000));
const METHODS = ['QR', 'MBank', 'О!Деньги', 'Накталай'];

// Админ: ар бир мастер бүгүн канча кызмат кылды, жумушка саат канчада келди, пайызы, канча которулду
export default function MasterWork() {
  const { masters } = useContent();
  const { role } = useAdminAuth();
  const [period, setPeriod] = useState<PeriodId>('day');
  const [repairs, setRepairs] = useState<BikeRepair[]>([]);
  const [pays, setPays] = useState<Record<string, MasterPay>>({});
  const [payouts, setPayouts] = useState<MasterPayout[]>([]);
  const [shifts, setShifts] = useState<MasterShift[]>([]);
  const [jobs, setJobs] = useState<MasterJob[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setErr(null);
    try {
      const [r, p, po, sh, jb] = await Promise.all([fetchBikeRepairs(), fetchMasterPays(), fetchPayouts(), fetchShifts(dayMinus(30)), fetchJobs('2000-01-01')]);
      setJobs(jb);
      setRepairs(r);
      setPays(p);
      setPayouts(po);
      setShifts(sh);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  }, []);
  // Барак ачылган сайын жаңыланат (ремонт жазып кайтканда да)
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const today = bishkekDay();
  const since = dayMinus(PERIODS.find((x) => x.id === period)!.days);
  const inPeriod = useMemo(() => repairs.filter((r) => bishkekDay(new Date(r.createdAt)) >= since), [repairs, since]);
  const todayList = useMemo(() => repairs.filter((r) => bishkekDay(new Date(r.createdAt)) === today), [repairs, today]);
  const list = masters.filter((m) => m.active || workOf(repairs, m, 0).repairs > 0);

  const totals = useMemo(() => {
    let earned = 0;
    let paid = 0;
    let services = 0;
    for (const m of list) {
      const pct = payOf(pays, m.id).percent;
      const w = withJobs(workOf(inPeriod, m, pct), jobs.filter((j) => j.masterId === m.id && j.day >= since), pct);
      earned += w.earned;
      services += w.services;
      paid += payouts.filter((p) => p.masterId === m.id && bishkekDay(new Date(p.createdAt)) >= since).reduce((s, p) => s + p.amount, 0);
    }
    return { earned, paid, services };
  }, [list, pays, inPeriod, payouts, since, jobs]);
  const came = new Set(shifts.filter((s) => s.day === today).map((s) => s.masterId)).size;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} />} keyboardShouldPersistTaps="handled">
      <Text style={styles.muted}>
        Мастерге тиешелүү акча = кызматтардын (услуга) суммасы × мастердин пайызы. Запчасть кирбейт. Ижара велосипеддеринин ремонту (QR) жана мастер өзү жазган башка иштер кирет. Мастердин атын басып, ар бир күндүн иштерин, төлөм жолун жана чектин сүрөтүн көрөсүз.
      </Text>
      {err && <Text style={{ color: colors.danger }}>{err}</Text>}
      <View style={styles.row}>
        {PERIODS.map((p) => (
          <Chip key={p.id} label={p.label} active={period === p.id} onPress={() => setPeriod(p.id)} />
        ))}
      </View>
      <View style={styles.stats}>
        <Stat label="Бүгүн жумушка келди" value={`${came} / ${list.length}`} color={colors.success} />
        <Stat label="Кызмат (услуга)" value={String(totals.services)} color={colors.primary} />
        <Stat label="Мастерлерге тиешелүү" value={formatPrice(totals.earned)} color="#7C2D12" />
        <Stat label="Которулду" value={formatPrice(totals.paid)} color="#2563EB" />
      </View>

      <ScreenLinks />
      <ReadyList branch="" admin />
      {list.length === 0 && <Text style={styles.muted}>Мастер жок — «Мастерлер» бөлүмүнөн кошуңуз.</Text>}
      {list.map((m) => (
        <MasterCard
          key={m.id}
          m={m}
          pay={payOf(pays, m.id)}
          all={repairs}
          period={inPeriod}
          todayList={todayList}
          payouts={payouts.filter((p) => p.masterId === m.id)}
          shifts={shifts.filter((s) => s.masterId === m.id)}
          jobs={jobs.filter((j) => j.masterId === m.id)}
          periodSince={since}
          open={open === m.id}
          onToggle={() => setOpen(open === m.id ? null : m.id)}
          canDelete={role === 'all'}
          onChanged={load}
        />
      ))}
    </ScrollView>
  );
}

// Ижарадан башка иштердин акысы да мастердин пайызына кирет (051)
function withJobs(w: WorkSum, list: MasterJob[], pct: number): WorkSum {
  const servicesSum = w.servicesSum + list.reduce((s, j) => s + j.servicesSum, 0);
  return { ...w, services: w.services + list.filter((j) => j.servicesSum > 0).length, servicesSum, earned: Math.round((servicesSum * pct) / 100) };
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={[styles.stat, { borderColor: color }]}>
      <Text style={[styles.statN, { color }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.statL}>{label}</Text>
    </View>
  );
}

function MasterCard(props: {
  m: Master;
  pay: MasterPay;
  all: BikeRepair[];
  period: BikeRepair[];
  todayList: BikeRepair[];
  payouts: MasterPayout[];
  shifts: MasterShift[];
  jobs: MasterJob[];
  periodSince: string;
  open: boolean;
  onToggle: () => void;
  canDelete: boolean;
  onChanged: () => void;
}) {
  const { m, pay, payouts, shifts, open } = props;
  const today = bishkekDay();
  const todays = shiftsOfDay(shifts, today);
  const shift = todays[0];
  const jobsToday = props.jobs.filter((j) => j.day === today);
  const wToday = withJobs(workOf(props.todayList, m, pay.percent), jobsToday, pay.percent);
  const wPeriod = withJobs(workOf(props.period, m, pay.percent), props.jobs.filter((j) => j.day >= props.periodSince), pay.percent);
  const wAll = withJobs(workOf(props.all, m, pay.percent), props.jobs, pay.percent);
  const js = daySum(jobsToday);
  const paidAll = payouts.reduce((s, p) => s + p.amount, 0);
  const paidPeriod = payouts.filter((p) => bishkekDay(new Date(p.createdAt)) >= props.periodSince).reduce((s, p) => s + p.amount, 0);
  const due = Math.max(0, wAll.earned - paidAll);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('QR');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const pay_ = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const n = parseInt(amount.replace(/\D/g, ''), 10) || 0;
      await addPayout(m.id, n, method, note.trim());
      setMsg({ ok: true, text: `✅ ${formatPrice(n)} которулду деп жазылды` });
      setAmount('');
      setNote('');
      props.onChanged();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
    setBusy(false);
  };

  return (
    <Card style={[styles.card, { borderLeftColor: shift ? colors.success : colors.border }]}>
      <Pressable onPress={props.onToggle} style={{ flexDirection: 'row', gap: 12 }} accessibilityRole="button">
        <View style={styles.thumb}>
          {m.photoUrl ? <Image source={{ uri: m.photoUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <MaterialCommunityIcons name="account-hard-hat" size={28} color={colors.primary} />}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.name}>
            {m.name} <Text style={styles.pct}>· {pay.percent}%</Text>
          </Text>
          <Text style={[styles.line, { color: shift ? colors.success : '#B45309', fontWeight: '800' }]}>
            {shift ? `🕘 Жумушта: ${shiftsText(todays)}` : '⏳ Бүгүн жумушка келе элек'}
          </Text>
          <Text style={styles.small}>
            {[m.branch && `📍 ${m.branch}`, m.outcall ? '🚗 Выездге чыгат' : '🏠 Выезд өчүк'].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <MaterialCommunityIcons name={open ? 'chevron-up' : 'chevron-down'} size={24} color={colors.muted} />
      </Pressable>

      <View style={styles.grid}>
        <Cell k="Бүгүн кызмат" v={`${wToday.services} · ${formatPrice(wToday.servicesSum)}`} />
        <Cell k="Мөөнөттө кызмат" v={`${wPeriod.services} · ${formatPrice(wPeriod.servicesSum)}`} />
        <Cell k={`Тиешелүү (${pay.percent}%)`} v={formatPrice(wPeriod.earned)} strong />
        <Cell k="Мөөнөттө которулду" v={formatPrice(paidPeriod)} />
      </View>
      {js.count > 0 && (
        <Text style={[styles.line, { fontWeight: '700' }]}>
          🧾 Бүгүн ижарадан башка: {js.count} иш · {formatPrice(js.total)}
          {jobsToday.some((j) => j.status === 'new') ? ' · текшериле элек бар' : ''}
        </Text>
      )}
      <View style={styles.dueRow}>
        <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>Жалпы: {formatPrice(wAll.earned)} · которулду {formatPrice(paidAll)}</Text>
        <Text style={{ color: due > 0 ? colors.danger : colors.success, fontWeight: '900' }}>{due > 0 ? `Берилиши керек: ${formatPrice(due)}` : 'Карыз жок ✅'}</Text>
      </View>

      {open && (
        <View style={{ gap: 10 }}>
          <DayJobs masterId={m.id} admin onChanged={props.onChanged} />
          <MasterPayView pay={pay} />
          <Text style={styles.h}>💸 Акча которуу</Text>
          <View style={styles.row}>
            {METHODS.map((x) => (
              <Chip key={x} label={x} active={method === x} onPress={() => setMethod(x)} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput style={[styles.in, { flex: 1 }]} value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder={due > 0 ? String(due) : 'Сумма'} placeholderTextColor={colors.muted} />
            {due > 0 && (
              <Pressable onPress={() => setAmount(String(due))} style={styles.fill}>
                <Text style={{ color: colors.primary, fontWeight: '800' }}>Баарын</Text>
              </Pressable>
            )}
          </View>
          <TextInput style={styles.in} value={note} onChangeText={setNote} placeholder="Эскертүү (мисалы: декабрь, 1-жарым)" placeholderTextColor={colors.muted} />
          {msg && <Text style={{ color: msg.ok ? colors.success : colors.danger, fontWeight: '600' }}>{msg.text}</Text>}
          <Button title={busy ? 'Жазылууда…' : 'Которулду деп жазуу'} icon="cash-check" onPress={pay_} disabled={busy || !(parseInt(amount, 10) > 0)} />

          {payouts.length > 0 && <Text style={styles.h}>Которулгандар</Text>}
          {payouts.slice(0, 30).map((p) => (
            <View key={p.id} style={styles.payout}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '900', color: colors.text }}>{formatPrice(p.amount)} <Text style={styles.small}>· {p.method}</Text></Text>
                <Text style={styles.small}>
                  {new Date(p.createdAt).toLocaleString('ru-RU', { timeZone: 'Asia/Bishkek', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  {p.note ? ` · ${p.note}` : ''}
                  {p.staff ? ` · ${p.staff}` : ''}
                </Text>
              </View>
              {props.canDelete && (
                <Pressable onPress={() => deletePayout(p.id).then(props.onChanged).catch(() => undefined)} hitSlop={8} accessibilityLabel="Өчүрүү">
                  <MaterialCommunityIcons name="delete-outline" size={20} color={colors.danger} />
                </Pressable>
              )}
            </View>
          ))}

          <ShiftCalendar masterId={m.id} />

          <Text style={styles.h}>⚙️ Пайызы жана реквизити</Text>
          <MasterPayEdit pay={pay} withPercent onSave={async (p) => { await saveMasterPay(p); props.onChanged(); }} />
        </View>
      )}
    </Card>
  );
}

function Cell({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <View style={styles.cell}>
      <Text style={styles.small}>{k}</Text>
      <Text style={{ fontWeight: strong ? '900' : '700', color: strong ? '#7C2D12' : colors.text, fontSize: strong ? 16 : 14 }}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1.5, padding: 10, alignItems: 'center' },
  statN: { fontSize: 20, fontWeight: '900' },
  statL: { fontSize: 12, color: colors.muted, textAlign: 'center' },
  card: { gap: 10, borderLeftWidth: 5 },
  thumb: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  name: { fontSize: 17, fontWeight: '900', color: colors.text },
  pct: { color: '#7C2D12', fontSize: 15 },
  line: { color: colors.text, fontSize: 14 },
  small: { color: colors.muted, fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.bg, borderRadius: radius.md, padding: 8, gap: 2 },
  dueRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  h: { fontWeight: '900', color: colors.text, fontSize: 15, marginTop: 4 },
  in: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text, backgroundColor: colors.bg },
  fill: { borderWidth: 1.5, borderColor: colors.primary, borderRadius: radius.md, paddingHorizontal: 12, justifyContent: 'center' },
  payout: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 6 },
});
