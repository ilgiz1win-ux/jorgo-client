import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { ReactNode, useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { MasterPayEdit } from '../admin/MasterPayBox';
import { Button, Card } from '../ui';
import { colors, radius } from '../../config/theme';
import { useContent } from '../../context/ContentContext';
import { BikeRepair, fetchBikeRepairs } from '../../lib/bikeRepairs';
import { formatPrice } from '../../lib/format';
import { ShiftCalendar } from './ShiftCalendar';
import { DayJobs } from './MasterJobs';
import { QueueControl } from './QueueControl';
import { fetchJobs, MasterJob } from '../../lib/masterJobs';
import type { AdminMaster } from '../../lib/masterLogins';
import { bishkekDay, fetchMasterPays, fetchPayouts, fetchShifts, hhmm, MasterPay, MasterPayout, MasterShift, payOf, shiftsOfDay, saveMyPay, setMyOutcall, shiftEnd, shiftStart, workOf } from '../../lib/masterWork';

const dayMinus = (n: number) => bishkekDay(new Date(Date.now() - n * 86400000));

// Мастердин иши: «Жумушка чыктым», «Выездге чыгуу», бүгүнкү кызматтар, пайызы, которулган акча.
// Админ панелде («Менин ишим») жана кардардын колдонмосундагы «Мастер» табында колдонулат.
// embedded — башка барактын ичинде (өз ScrollView'сусуз); actions — кошумча баскычтар.
export function MasterWork({ me, actions, embedded }: { me: AdminMaster | null; actions?: ReactNode; embedded?: boolean }) {
  const { masters } = useContent();
  const [repairs, setRepairs] = useState<BikeRepair[]>([]);
  const [pay, setPay] = useState<MasterPay | null>(null);
  const [payouts, setPayouts] = useState<MasterPayout[]>([]);
  const [todayShifts, setTodayShifts] = useState<MasterShift[]>([]);
  const [outcall, setOutcall] = useState(false);
  const [askOutcall, setAskOutcall] = useState(false);
  const [askEnd, setAskEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showPay, setShowPay] = useState(false);
  // Ижарадан башка иштер (051): иштин акысы да пайызга кирет
  const [jobs, setJobs] = useState<MasterJob[]>([]);

  const last = todayShifts[todayShifts.length - 1];
  const working = !!last && !last.endedAt;
  const mine = me ? masters.find((m) => m.id === me.id) : undefined;
  useEffect(() => {
    if (mine) setOutcall(mine.outcall);
  }, [mine]);

  const load = useCallback(async () => {
    if (!me) return;
    setBusy(true);
    try {
      const [r, p, po, sh, jb] = await Promise.all([fetchBikeRepairs(), fetchMasterPays(), fetchPayouts(me.id), fetchShifts(dayMinus(0), me.id), fetchJobs('2000-01-01', me.id)]);
      setJobs(jb);
      setRepairs(r);
      setPay(payOf(p, me.id));
      setPayouts(po);
      setTodayShifts(shiftsOfDay(sh, bishkekDay()));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  }, [me]);
  // Барак ачылган сайын жаңыланат (ремонт жазып кайтканда да)
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };

  if (!me) return <Text style={{ padding: 16, color: colors.muted }}>Бул барак мастерлер үчүн. Мастер өз Gmail'и менен кириши керек.</Text>;
  const pct = pay?.percent ?? 50;
  const today = bishkekDay();
  const month = today.slice(0, 7);
  const wToday = workOf(repairs.filter((r) => bishkekDay(new Date(r.createdAt)) === today), me, pct);
  const wMonth = workOf(repairs.filter((r) => bishkekDay(new Date(r.createdAt)).startsWith(month)), me, pct);
  const wAll = workOf(repairs, me, pct);
  // Кошумча иштер: кызмат саны жана пайызы
  const addJobs = (w: typeof wAll, list: MasterJob[]) => {
    const sv = list.reduce((s, j) => s + j.servicesSum, 0);
    w.services += list.filter((j) => j.servicesSum > 0).length;
    w.servicesSum += sv;
    w.earned = Math.round((w.servicesSum * pct) / 100);
  };
  addJobs(wToday, jobs.filter((j) => j.day === today));
  addJobs(wMonth, jobs.filter((j) => j.day.startsWith(month)));
  addJobs(wAll, jobs);
  const paidAll = payouts.reduce((s, p) => s + p.amount, 0);
  const due = Math.max(0, wAll.earned - paidAll);

  const toggleOutcall = (v: boolean) => {
    if (v) return setAskOutcall(true);
    setOutcall(false);
    act(() => setMyOutcall(me.id, false));
  };

  return (
    <Wrap embedded={embedded} busy={busy} onRefresh={load}>
      {!embedded && (
        <View style={{ alignItems: 'center', gap: 2 }}>
          <Text style={styles.hello}>👨‍🔧 {me.name}</Text>
          {!!me.branch && <Text style={styles.muted}>📍 {me.branch}</Text>}
        </View>
      )}
      {err && <Text style={{ color: colors.danger }}>{err}</Text>}

      {/* Жумушка чыгуу: бир күндө бир нече жолу келип-кетсе болот */}
      <Card style={[styles.box, { borderColor: working ? colors.success : colors.primary }]}>
        {todayShifts.map((s, i) => (
          <View key={s.id} style={{ gap: 2 }}>
            <Text style={[i === 0 ? styles.big : styles.line, { color: colors.success, fontWeight: '800' }]}>
              {i === 0 ? '✅ Жумушка келдиңиз' : '🔁 Кайра келдиңиз'}: {hhmm(s.startedAt)}
            </Text>
            {!!s.endedAt && <Text style={styles.line}>🏁 Жумуштан кеттиңиз: {hhmm(s.endedAt)}</Text>}
          </View>
        ))}
        {working ? (
          askEnd ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.line}>Жумуштан кетесизби?</Text>
              <View style={styles.row}>
                <Button title="Жок" variant="outline" onPress={() => setAskEnd(false)} style={{ flex: 1 }} />
                <Button title="Ооба, кеттим" icon="exit-run" onPress={() => { setAskEnd(false); act(() => shiftEnd(me.id)); }} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
            <Button title="Жумуштан кеттим" icon="exit-run" variant="outline" onPress={() => setAskEnd(true)} disabled={busy} />
          )
        ) : (
          <>
            {todayShifts.length === 0 && <Text style={styles.line}>Жумушка келгенде басыңыз — админге саат канчада келгениңиз көрүнөт.</Text>}
            <Pressable style={[styles.startBtn, busy && { opacity: 0.6 }]} disabled={busy} onPress={() => act(() => shiftStart(me.id, me.branch))} accessibilityRole="button">
              <MaterialCommunityIcons name="account-clock" size={30} color="#fff" />
              <Text style={styles.startTxt}>{todayShifts.length ? 'Кайра жумушка чыктым' : 'Жумушка чыктым'}</Text>
            </Pressable>
          </>
        )}
      </Card>

      <QueueControl master={{ id: me.id, name: me.name, branch: me.branch }} />

      {/* Выезд */}
      <Card style={[styles.box, { borderColor: outcall ? '#2563EB' : colors.border }]}>
        <View style={styles.row}>
          <MaterialCommunityIcons name="car-side" size={26} color={outcall ? '#2563EB' : colors.muted} />
          <View style={{ flex: 1 }}>
            <Text style={styles.h}>Выездге чыгуу</Text>
            <Text style={styles.muted}>{outcall ? '🚗 Күйүк: кардарлар сизди үйүнө чакыра алат' : 'Өчүк: выезд заказы сизге түшпөйт'}</Text>
          </View>
          <Switch value={outcall} onValueChange={toggleOutcall} disabled={busy} trackColor={{ true: '#2563EB', false: colors.border }} />
        </View>
        {askOutcall && (
          <View style={styles.ask}>
            <Text style={{ fontWeight: '900', color: colors.text, fontSize: 16, textAlign: 'center' }}>🚗 Чын эле выездге даярсызбы?</Text>
            <Text style={[styles.muted, { textAlign: 'center' }]}>Күйгүзсөңүз, кардарлар сизди үйүнө чакыра баштайт.</Text>
            <View style={styles.row}>
              <Button title="Жок" variant="outline" onPress={() => setAskOutcall(false)} style={{ flex: 1 }} />
              <Button title="Ооба, даярмын" icon="check" onPress={() => { setAskOutcall(false); setOutcall(true); act(() => setMyOutcall(me.id, true)); }} style={{ flex: 1 }} />
            </View>
          </View>
        )}
      </Card>

      <DayJobs masterId={me.id} onChanged={load} />

      <ShiftCalendar masterId={me.id} refreshKey={todayShifts} />

      {/* Иш жана акча */}
      <Card style={{ gap: 8 }}>
        <Text style={styles.h}>📊 Менин ишим · пайызым {pct}%</Text>
        <View style={styles.grid}>
          <Cell k="Бүгүн кызмат" v={String(wToday.services)} />
          <Cell k="Бүгүн тиешелүү" v={formatPrice(wToday.earned)} strong />
          <Cell k="Ушул айда кызмат" v={String(wMonth.services)} />
          <Cell k="Ушул айда тиешелүү" v={formatPrice(wMonth.earned)} strong />
        </View>
        <Text style={styles.muted}>Тиешелүү = кызматтардын (иштин акысы) суммасы × {pct}% (запчасть кирбейт). Ижарадагы ремонттор жана кошумча иштер кирет.</Text>
        <View style={styles.dueRow}>
          <Text style={styles.line}>Жалпы {formatPrice(wAll.earned)} · алдым {formatPrice(paidAll)}</Text>
          <Text style={{ fontWeight: '900', color: due > 0 ? '#B45309' : colors.success }}>{due > 0 ? `Күтүлүүдө: ${formatPrice(due)}` : 'Баары алынды ✅'}</Text>
        </View>
      </Card>

      {actions}

      {payouts.length > 0 && (
        <Card style={{ gap: 6 }}>
          <Text style={styles.h}>💸 Мага которулгандар</Text>
          {payouts.slice(0, 20).map((p) => (
            <Text key={p.id} style={styles.line}>
              {new Date(p.createdAt).toLocaleDateString('ru-RU', { timeZone: 'Asia/Bishkek' })} · <Text style={{ fontWeight: '900' }}>{formatPrice(p.amount)}</Text> · {p.method}
              {p.note ? ` · ${p.note}` : ''}
            </Text>
          ))}
        </Card>
      )}

      {pay && (
        <Card style={{ gap: 8 }}>
          <Pressable onPress={() => setShowPay(!showPay)} style={styles.row} accessibilityRole="button">
            <Text style={[styles.h, { flex: 1 }]}>💳 Акча кайда которулсун (банк, QR)</Text>
            <MaterialCommunityIcons name={showPay ? 'chevron-up' : 'chevron-down'} size={22} color={colors.muted} />
          </Pressable>
          {!showPay && <Text style={styles.muted}>{pay.bank || pay.account ? `${pay.bank} ${pay.account}`.trim() + (pay.qrUrl ? ' · QR бар' : '') : 'Коюла элек — басып толтуруңуз'}</Text>}
          {showPay && <MasterPayEdit pay={pay} onSave={(p) => saveMyPay(me.id, p.bank, p.account, p.qrUrl).then(load)} />}
        </Card>
      )}
    </Wrap>
  );
}

function Wrap({ embedded, busy, onRefresh, children }: { embedded?: boolean; busy: boolean; onRefresh: () => void; children: ReactNode }) {
  if (embedded) return <View style={{ gap: 12 }}>{children}</View>;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={busy} onRefresh={onRefresh} />} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

function Cell({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <View style={styles.cell}>
      <Text style={styles.small}>{k}</Text>
      <Text style={{ fontWeight: '900', color: strong ? colors.success : colors.text, fontSize: 18 }}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hello: { fontSize: 22, fontWeight: '900', color: colors.text },
  muted: { color: colors.muted, fontSize: 13 },
  small: { color: colors.muted, fontSize: 12 },
  line: { color: colors.text, fontSize: 14 },
  big: { fontSize: 18, fontWeight: '900' },
  h: { fontWeight: '900', color: colors.text, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  box: { gap: 10, borderWidth: 2 },
  startBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: colors.success, borderRadius: radius.lg, paddingVertical: 18 },
  startTxt: { color: '#fff', fontWeight: '900', fontSize: 20 },
  ask: { gap: 8, backgroundColor: '#EFF6FF', borderRadius: radius.md, padding: 12, borderWidth: 1.5, borderColor: '#2563EB' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.bg, borderRadius: radius.md, padding: 10, gap: 2 },
  dueRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
});
