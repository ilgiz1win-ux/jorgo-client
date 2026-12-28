import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { bishkekDay, fetchShifts, MasterShift, shiftsOfDay, shiftsText } from '../../lib/masterWork';
import { Card } from '../ui';

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const WEEK = ['Дш', 'Шш', 'Шр', 'Бш', 'Жм', 'Иш', 'Жк'];
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

// Сменанын узактыгы (мүнөт): ачык смена бүгүн болсо — азыркы убакытка чейин, мурунку күнү жабылбай калса — эсептелбейт
const minutesOf = (s: MasterShift, today: string) => {
  const end = s.endedAt ? Date.parse(s.endedAt) : s.day === today ? Date.now() : NaN;
  const m = (end - Date.parse(s.startedAt)) / 60000;
  return Number.isFinite(m) && m > 0 ? m : 0;
};
export const fmtHours = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} с${m ? ` ${m} мүн` : ''}` : `${m} мүн`;
};

// Мастердин жумуш календары: кайсы күнү келди, канча саат иштеди. Күндү басса — так убакыттары.
export function ShiftCalendar({ masterId, refreshKey }: { masterId: string; refreshKey?: unknown }) {
  const today = bishkekDay();
  const [y0, m0] = today.split('-').map(Number);
  const [ym, setYm] = useState({ y: y0, m: m0 - 1 });
  const [shifts, setShifts] = useState<MasterShift[]>([]);
  const [sel, setSel] = useState<string | null>(today);

  const first = dayKey(ym.y, ym.m, 1);
  const next = ym.m === 11 ? dayKey(ym.y + 1, 0, 1) : dayKey(ym.y, ym.m + 1, 1);
  useEffect(() => {
    let live = true;
    fetchShifts(first, masterId).then((l) => live && setShifts(l.filter((s) => s.day < next)));
    return () => {
      live = false;
    };
  }, [first, next, masterId, refreshKey]);

  const byDay = useMemo(() => {
    const r: Record<string, number> = {};
    for (const s of shifts) r[s.day] = (r[s.day] ?? 0) + minutesOf(s, today);
    return r;
  }, [shifts, today]);
  const days = Object.keys(byDay).length;
  const total = Object.values(byDay).reduce((a, b) => a + b, 0);

  const nDays = new Date(Date.UTC(ym.y, ym.m + 1, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(ym.y, ym.m, 1)).getUTCDay() + 6) % 7; // дүйшөмбүдөн баштайбыз
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: nDays }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  // Келечектеги айга өтпөйбүз
  const canNext = first < today.slice(0, 8) + '01';
  const go = (d: number) => {
    const m = ym.m + d;
    setYm({ y: ym.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 });
    setSel(null);
  };
  const selShifts = sel ? shiftsOfDay(shifts, sel) : [];

  return (
    <Card style={{ gap: 10 }}>
      <View style={styles.head}>
        <Pressable onPress={() => go(-1)} hitSlop={10} accessibilityLabel="Мурунку ай">
          <MaterialCommunityIcons name="chevron-left" size={28} color={colors.primary} />
        </Pressable>
        <Text style={styles.title}>
          📅 {MONTHS[ym.m]} {ym.y}
        </Text>
        <Pressable onPress={() => go(1)} hitSlop={10} disabled={!canNext} accessibilityLabel="Кийинки ай">
          <MaterialCommunityIcons name="chevron-right" size={28} color={canNext ? colors.primary : colors.border} />
        </Pressable>
      </View>
      <Text style={styles.sum}>
        Иштеген күн: <Text style={styles.b}>{days}</Text> · Жалпы: <Text style={styles.b}>{fmtHours(total)}</Text>
      </Text>
      <View style={styles.grid}>
        {WEEK.map((w) => (
          <Text key={w} style={[styles.cell, styles.wk]}>
            {w}
          </Text>
        ))}
        {cells.map((d, i) => {
          if (!d) return <View key={`e${i}`} style={styles.cell} />;
          const k = dayKey(ym.y, ym.m, d);
          const min = byDay[k];
          const on = min !== undefined;
          return (
            <Pressable key={k} onPress={() => setSel(k)} style={[styles.cell, styles.day, on && styles.on, k === today && styles.today, sel === k && styles.sel]} accessibilityRole="button">
              <Text style={[styles.num, on && { color: '#fff' }]}>{d}</Text>
              {on && <Text style={styles.hrs}>{min >= 60 ? `${Math.round(min / 6) / 10}с` : `${Math.round(min)}м`}</Text>}
            </Pressable>
          );
        })}
      </View>
      {sel && (
        <View style={styles.detail}>
          <Text style={styles.b}>{sel.split('-').reverse().join('.')}</Text>
          {selShifts.length ? (
            <>
              <Text style={styles.line}>🕘 {shiftsText(selShifts)}</Text>
              <Text style={styles.line}>⏱ Иштеди: {fmtHours(byDay[sel] ?? 0)}</Text>
            </>
          ) : (
            <Text style={styles.line}>Бул күнү жумушка келген эмес</Text>
          )}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 17, fontWeight: '900', color: colors.text },
  sum: { color: colors.muted, textAlign: 'center' },
  b: { fontWeight: '900', color: colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 2, alignItems: 'center', justifyContent: 'center' },
  wk: { aspectRatio: undefined, height: 22, fontSize: 12, fontWeight: '800', color: colors.muted, textAlign: 'center' },
  day: { borderRadius: radius.md, borderWidth: 2, borderColor: 'transparent' },
  on: { backgroundColor: colors.success },
  today: { borderColor: colors.primary },
  sel: { borderColor: '#2563EB' },
  num: { fontWeight: '800', color: colors.text, fontSize: 14 },
  hrs: { fontSize: 10, fontWeight: '800', color: '#fff' },
  detail: { backgroundColor: colors.bg, borderRadius: radius.md, padding: 10, gap: 2 },
  line: { color: colors.text },
});
