import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { Called, callNext, fetchQueueBoard, myCalled, QBoard, qServiceLabel, setTicket } from '../../lib/queue';
import { Button, Card } from '../ui';

// Мастер: кезектеги кардарларды чакыруу. Экранда «310 → Азамат» чыгат, кардарга билдирме барат.
export function QueueControl({ master }: { master: { id: string; name: string; branch: string } }) {
  const [board, setBoard] = useState<QBoard | null>(null);
  const [cur, setCur] = useState<Called | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!master.branch) return;
    fetchQueueBoard(master.branch).then(setBoard).catch((e) => setMsg(e instanceof Error ? e.message : String(e)));
    myCalled(master.id).then(setCur).catch(() => {});
  }, [master.branch, master.id]);
  useEffect(() => {
    load();
    const i = setInterval(load, 15000);
    return () => clearInterval(i);
  }, [load]);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Ката');
    }
    setBusy(false);
    load();
  };
  if (!master.branch) return null;
  const waiting = board?.waiting ?? 0;
  return (
    <Card style={{ gap: 10 }}>
      <Text style={styles.h}>🎫 Кезек · 📍 {master.branch}</Text>
      <Text style={styles.line}>
        Күтүп жатат: <Text style={{ fontWeight: '900' }}>{waiting}</Text>
        {board?.next.length ? ` · кийинки: ${board.next.slice(0, 5).join(', ')}` : ''}
      </Text>
      {cur && (
        <View style={styles.cur}>
          <Text style={styles.curL}>Азыр сизде</Text>
          <Text style={styles.curN}>{cur.number}</Text>
          <Text style={styles.line}>
            {qServiceLabel(cur.service)}
            {cur.name ? ` · ${cur.name}` : ''}
          </Text>
          <View style={styles.row}>
            <Button title="Кайра чакыруу" icon="bell-ring" variant="outline" onPress={() => run(() => setTicket(cur.id, 'called'))} disabled={busy} style={{ flex: 1 }} />
            <Button title="Келген жок" variant="outline" onPress={() => run(() => setTicket(cur.id, 'skipped'))} disabled={busy} style={{ flex: 1 }} />
          </View>
        </View>
      )}
      <Button
        title={waiting ? (cur ? 'Бүттү · кийинкини чакыруу' : 'Кийинкини чакыруу') : cur ? 'Бүттү' : 'Кезекте эч ким жок'}
        icon="account-arrow-right"
        onPress={() => run(async () => (waiting ? callNext(master.branch, master) : cur ? setTicket(cur.id, 'done') : null))}
        disabled={busy || (!waiting && !cur)}
      />
      {!!msg && <Text style={{ color: colors.danger, fontWeight: '700' }}>{msg}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  h: { fontWeight: '900', color: colors.text, fontSize: 16 },
  line: { color: colors.text, fontSize: 14 },
  row: { flexDirection: 'row', gap: 8, width: '100%' },
  cur: { alignItems: 'center', gap: 6, backgroundColor: '#DCFCE7', borderRadius: radius.md, padding: 12 },
  curL: { color: colors.muted, fontWeight: '800' },
  curN: { fontSize: 56, fontWeight: '900', color: colors.success },
});
