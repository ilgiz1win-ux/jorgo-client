import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { addOffline, Called, callNext, fetchQueueBoard, myCalled, Q_SERVICES, QBoard, QService, qServiceLabel, setTicket, sourceIcon } from '../../lib/queue';
import { Button, Card, Chip } from '../ui';

// Мастер: кезек. Чакыруу → «Кардар келди, иш башталды» → «Бүттү». Телефону жок кардарга офлайн номер берет.
export function QueueControl({ master }: { master: { id: string; name: string; branch: string } }) {
  const [board, setBoard] = useState<QBoard | null>(null);
  const [cur, setCur] = useState<Called | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [svc, setSvc] = useState<QService>('repair');
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [given, setGiven] = useState<number | null>(null);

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
  const serving = cur?.status === 'serving';

  return (
    <Card style={{ gap: 10 }}>
      <Text style={styles.h}>🎫 Кезек · 📍 {master.branch}</Text>

      {cur && (
        <View style={[styles.cur, serving && { backgroundColor: '#DBEAFE' }]}>
          <Text style={styles.curL}>{serving ? '🔧 Жасалып жатат' : '🔔 Чакырдыңыз — кардар келе жатат'}</Text>
          <Text style={[styles.curN, serving && { color: '#1D4ED8' }]}>
            {cur.number} <Text style={{ fontSize: 18 }}>{sourceIcon(cur.source)}</Text>
          </Text>
          <Text style={styles.line}>
            {qServiceLabel(cur.service)}
            {cur.name ? ` · ${cur.name}` : ''}
          </Text>
          {!!cur.note && <Text style={styles.note}>📝 {cur.note}</Text>}
          {!serving && <Button title="Кардар келди — иш башталды" icon="wrench" onPress={() => run(() => setTicket(cur.id, 'serving'))} disabled={busy} style={{ width: '100%' }} />}
          <View style={styles.row}>
            {!serving && <Button title="Кайра чакыруу" icon="bell-ring" variant="outline" onPress={() => run(() => setTicket(cur.id, 'called'))} disabled={busy} style={{ flex: 1 }} />}
            {!serving && <Button title="Келген жок" variant="outline" onPress={() => run(() => setTicket(cur.id, 'skipped'))} disabled={busy} style={{ flex: 1 }} />}
          </View>
        </View>
      )}

      <Button
        title={waiting ? (cur ? 'Бүттү · кийинкини чакыруу' : 'Кийинкини чакыруу') : cur ? 'Бүттү' : 'Кезекте эч ким жок'}
        icon="account-arrow-right"
        onPress={() => run(async () => (waiting ? callNext(master.branch, master) : cur ? setTicket(cur.id, 'done') : null))}
        disabled={busy || (!waiting && !cur)}
      />

      <Text style={styles.line}>
        Күтүп жатат: <Text style={{ fontWeight: '900' }}>{waiting}</Text>
        {board?.done ? ` · бүгүн бүттү: ${board.done}` : ''}
      </Text>
      {board?.next.map((n) => (
        <View key={n.number} style={styles.wait}>
          <Text style={styles.wNum}>{n.number}</Text>
          <Text style={{ fontSize: 15 }}>{sourceIcon(n.source)}</Text>
          <Text style={[styles.line, { flex: 1 }]} numberOfLines={2}>
            {qServiceLabel(n.service)}
            {n.note ? ` · ${n.note}` : ''}
          </Text>
        </View>
      ))}
      <Text style={styles.muted}>📱 колдонмодон · 🏪 точкадан (офлайн)</Text>

      {/* Телефону жок кардарга номер */}
      {given !== null && (
        <View style={styles.given}>
          <Text style={styles.curL}>Кардарга айтыңыз:</Text>
          <Text style={styles.curN}>{given}</Text>
          <Button title="Жабуу" variant="outline" onPress={() => setGiven(null)} />
        </View>
      )}
      {adding ? (
        <View style={styles.add}>
          <Text style={styles.lbl}>🏪 Офлайн номер берүү</Text>
          <View style={styles.row}>
            {Q_SERVICES.map((s) => (
              <Chip key={s.id} label={`${s.icon} ${s.label}`} active={svc === s.id} onPress={() => setSvc(s.id)} />
            ))}
          </View>
          <TextInput style={styles.in} value={note} onChangeText={setNote} maxLength={120} placeholder="Эмне иш? Мисалы: тормоз иштебейт" placeholderTextColor={colors.muted} accessibilityLabel="Эмне иш" />
          <TextInput style={styles.in} value={name} onChangeText={setName} maxLength={60} placeholder="Кардардын аты (милдеттүү эмес, экранда көрүнбөйт)" placeholderTextColor={colors.muted} accessibilityLabel="Кардардын аты" />
          <View style={styles.row}>
            <Button title="Жок" variant="outline" onPress={() => setAdding(false)} style={{ flex: 1 }} />
            <Button
              title="Номер берүү"
              icon="ticket-confirmation"
              disabled={busy}
              style={{ flex: 2 }}
              onPress={() =>
                run(async () => {
                  const r = await addOffline(master.branch, svc, name, note);
                  setGiven(r.number);
                  setAdding(false);
                  setNote('');
                  setName('');
                })
              }
            />
          </View>
        </View>
      ) : (
        <Button title="Офлайн номер берүү (телефону жок кардар)" icon="plus" variant="outline" onPress={() => setAdding(true)} />
      )}
      {!!msg && <Text style={{ color: colors.danger, fontWeight: '700' }}>{msg}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  h: { fontWeight: '900', color: colors.text, fontSize: 16 },
  lbl: { fontWeight: '800', color: colors.text },
  line: { color: colors.text, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 12 },
  note: { color: colors.text, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: '100%' },
  cur: { alignItems: 'center', gap: 6, backgroundColor: '#DCFCE7', borderRadius: radius.md, padding: 12 },
  curL: { color: colors.muted, fontWeight: '800' },
  curN: { fontSize: 56, fontWeight: '900', color: colors.success },
  wait: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 },
  wNum: { fontWeight: '900', fontSize: 18, color: colors.primary, minWidth: 44 },
  given: { alignItems: 'center', gap: 4, backgroundColor: '#FEF9C3', borderRadius: radius.md, padding: 12 },
  add: { gap: 8, backgroundColor: colors.bg, borderRadius: radius.md, padding: 10 },
  in: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text, backgroundColor: '#fff' },
});
