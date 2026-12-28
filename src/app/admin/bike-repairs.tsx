import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BikeRepairView } from '../../components/admin/BikeRepairForm';
import { Button, Card, Chip } from '../../components/ui';
import { colors, radius } from '../../config/theme';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useContent } from '../../context/ContentContext';
import { BikeRepair, fetchBikeRepairs } from '../../lib/bikeRepairs';
import { fmtSom } from '../../lib/wallet';

// Ремонт эсеби: точкалардагы ижара велосипеддеринин ремонту өзүнчө эсептелет
const PERIODS = [
  { id: 'day', label: 'Бүгүн', days: 0 },
  { id: 'week', label: '7 күн', days: 7 },
  { id: 'month', label: '30 күн', days: 30 },
  { id: 'all', label: 'Баары', days: -1 },
] as const;
type PeriodId = (typeof PERIODS)[number]['id'];

const sinceOf = (p: PeriodId) => {
  const d = PERIODS.find((x) => x.id === p)!.days;
  if (d < 0) return undefined;
  const t = new Date(new Date().toDateString());
  t.setDate(t.getDate() - d);
  return t.toISOString();
};

export default function BikeRepairs() {
  const { role, branch: myBranch, master: me } = useAdminAuth();
  // Кардардын колдонмосундагы мастер — өзүнүн сканерине
  const inApp = !usePathname().startsWith('/admin');
  const { branches } = useContent();
  const [period, setPeriod] = useState<PeriodId>('month');
  const [branch, setBranch] = useState(role === 'branch' ? myBranch : '');
  const [list, setList] = useState<BikeRepair[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setErr(null);
    try {
      setList(await fetchBikeRepairs({ since: sinceOf(period) }));
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m.includes('bike_repairs') ? 'SQL иштетиле элек (044_admin_roles.sql).' : m);
    }
    setBusy(false);
  }, [period]);
  useEffect(() => {
    load();
  }, [load]);

  // Мастер өз ремонтторун гана көрөт (серверде да ушундай)
  const shown = useMemo(() => list.filter((r) => (!branch || r.branch === branch) && (!me || r.master === me.name)), [list, branch, me]);
  const sum = useMemo(() => {
    const s = { total: 0, renter: 0, owner: 0, paid: 0, debt: 0, parts: 0, services: 0 };
    const byMaster = new Map<string, { n: number; total: number }>();
    const byBranch = new Map<string, { n: number; total: number }>();
    for (const r of shown) {
      s.total += r.total;
      if (r.payer === 'owner') s.owner += r.total;
      else {
        s.renter += r.total;
        s.paid += r.paidNow;
        s.debt += r.debtAdded;
      }
      s.parts += r.parts.reduce((a, l) => a + l.price * (l.qty ?? 1), 0);
      s.services += r.services.reduce((a, l) => a + l.price, 0);
      const m = byMaster.get(r.master) ?? { n: 0, total: 0 };
      byMaster.set(r.master, { n: m.n + 1, total: m.total + r.total });
      const b = byBranch.get(r.branch) ?? { n: 0, total: 0 };
      byBranch.set(r.branch, { n: b.n + 1, total: b.total + r.total });
    }
    const sort = (m: Map<string, { n: number; total: number }>) => [...m.entries()].sort((a, b) => b[1].total - a[1].total);
    return { ...s, byMaster: sort(byMaster), byBranch: sort(byBranch) };
  }, [shown]);

  const stat = (label: string, v: number, color?: string) => (
    <View style={styles.stat}>
      <Text style={[styles.statV, color ? { color } : null]}>{fmtSom(v)}</Text>
      <Text style={styles.statL}>{label}</Text>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.wrap} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} />}>
      <Text style={styles.hint}>Ижара велосипеддеринин ремонту өзүнчө эсептелет. Ремонтту точкада велосипеддин QR'ин скандап жазасыз.</Text>
      <Button title="QR скандап ремонт жазуу" icon="qrcode-scan" onPress={() => router.push(inApp ? '/master-scan' : '/admin/scan')} />
      <View style={styles.chips}>
        {PERIODS.map((p) => (
          <Chip key={p.id} label={p.label} active={period === p.id} onPress={() => setPeriod(p.id)} />
        ))}
      </View>
      {role !== 'branch' && (
        <View style={styles.chips}>
          <Chip label="Бардык точкалар" active={!branch} onPress={() => setBranch('')} />
          {branches.map((b) => (
            <Chip key={b.name} label={b.name} active={branch === b.name} onPress={() => setBranch(b.name)} />
          ))}
        </View>
      )}
      {err && <Text style={{ color: colors.danger, fontWeight: '700' }}>{err}</Text>}

      <Card style={{ gap: 10 }}>
        <Text style={styles.h}>
          Жыйынтык · {shown.length} ремонт{branch ? ` · ${branch}` : ''}
        </Text>
        <View style={styles.grid}>
          {stat('Жалпы ремонт', sum.total, colors.primary)}
          {stat('Запчасть', sum.parts)}
          {stat('Кызмат', sum.services)}
          {stat('Ижарага берген төлөйт', sum.owner, '#9A3412')}
          {stat('Ижара алуучу төлөйт', sum.renter)}
          {stat('Алуучудан алынды', sum.paid, colors.success)}
          {stat('Карызга жазылды', sum.debt, colors.danger)}
        </View>
      </Card>

      {sum.byMaster.length > 0 && (
        <Card style={{ gap: 6 }}>
          <Text style={styles.h}>👨‍🔧 Мастерлер</Text>
          {sum.byMaster.map(([k, v]) => (
            <View key={k} style={styles.kv}>
              <Text style={styles.k}>{k}</Text>
              <Text style={styles.v}>
                {v.n} ремонт · {fmtSom(v.total)}
              </Text>
            </View>
          ))}
        </Card>
      )}
      {role !== 'branch' && !branch && sum.byBranch.length > 0 && (
        <Card style={{ gap: 6 }}>
          <Text style={styles.h}>📍 Точкалар</Text>
          {sum.byBranch.map(([k, v]) => (
            <View key={k} style={styles.kv}>
              <Text style={styles.k}>{k}</Text>
              <Text style={styles.v}>
                {v.n} ремонт · {fmtSom(v.total)}
              </Text>
            </View>
          ))}
        </Card>
      )}

      <Card style={{ gap: 8 }}>
        <Text style={styles.h}>Тарых</Text>
        {shown.length === 0 && <Text style={styles.hint}>Бул мөөнөттө ремонт жок</Text>}
        {shown.map((r) => (
          <BikeRepairView key={r.id} r={r} showBike />
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 12, paddingBottom: 40 },
  hint: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  h: { fontSize: 17, fontWeight: '900', color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.bg, borderRadius: radius.md, padding: 10, gap: 2 },
  statV: { fontSize: 18, fontWeight: '900', color: colors.text },
  statL: { fontSize: 12, color: colors.muted, fontWeight: '700' },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  k: { color: colors.text, fontWeight: '700', flex: 1 },
  v: { color: colors.text, fontWeight: '800' },
});
