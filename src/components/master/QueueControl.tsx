import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { addOffline, Called, callNext, fetchLeftToday, fetchQueueBoard, LEFT_REASONS, LeftRow, markLeft, MAX_ACTIVE, myActive, phoneOk, Q_SERVICES, QBoard, QService, QSet, qServiceLabel, setTicket, sourceIcon } from '../../lib/queue';
import { Button, Card, Chip } from '../ui';
import { ReadyList } from './ReadyList';

const ST: Record<string, { t: string; bg: string; c: string }> = {
  called: { t: '🔔 Чакырылды — келе жатат', bg: '#DCFCE7', c: colors.success },
  serving: { t: '🔧 Жасалып жатат', bg: '#DBEAFE', c: '#1D4ED8' },
  hold: { t: '⏸ Кардардын жообун күтүп жатат', bg: '#FEF3C7', c: '#B45309' },
};

// Мастер: кезек. Бир убакта 3 кардарга чейин. Телефону жок кардарга офлайн номер берет.
export function QueueControl({ master }: { master: { id: string; name: string; branch: string } }) {
  const [board, setBoard] = useState<QBoard | null>(null);
  const [mine, setMine] = useState<Called[]>([]);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [svc, setSvc] = useState<QService>('repair');
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [leaving, setLeaving] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [left, setLeft] = useState<LeftRow[]>([]);
  const [given, setGiven] = useState<{ number: number; later: boolean } | null>(null);

  const load = useCallback(() => {
    if (!master.branch) return;
    fetchQueueBoard(master.branch).then(setBoard).catch((e) => setMsg(e instanceof Error ? e.message : String(e)));
    myActive(master.id).then(setMine).catch(() => {});
    fetchLeftToday(master.branch).then(setLeft).catch(() => {});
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
    setTick((x) => x + 1);
    load();
  };
  if (!master.branch) return null;
  const waiting = board?.waiting ?? 0;
  const full = mine.length >= MAX_ACTIVE;
  const set = (id: string, s: QSet) => run(() => setTicket(id, s));

  return (
    <>
    <Card style={{ gap: 10 }}>
      <Text style={styles.h}>
        🎫 Кезек · 📍 {master.branch} · сизде {mine.length}/{MAX_ACTIVE}
      </Text>
      {board?.closed && <Text style={styles.night}>🧹 {board.closeHour}:00 — уборка. Кезек жабык; күтүп жаткандар эртеңкиге жылды. Колуңуздагы кардарларды бүтүрүңүз.</Text>}

      {mine.map((c) => {
        const st = ST[c.status] ?? ST.called;
        return (
          <View key={c.id} style={[styles.cur, { backgroundColor: st.bg }]}>
            <View style={styles.curTop}>
              <Text style={[styles.curN, { color: st.c }]}>{c.number}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.curL, { color: st.c }]}>{st.t}</Text>
                <Text style={styles.line}>
                  {sourceIcon(c.source)} {qServiceLabel(c.service)}
                  {c.name ? ` · ${c.name}` : ''}
                </Text>
                {!!c.note && <Text style={styles.note}>📝 {c.note}</Text>}
                {!!c.phone && (
                  <Pressable onPress={() => Linking.openURL(`tel:${c.phone}`).catch(() => {})} accessibilityRole="link">
                    <Text style={styles.phone}>📞 {c.phone}</Text>
                  </Pressable>
                )}
              </View>
            </View>
            <View style={styles.row}>
              {c.status === 'called' && <Button title="Келди — иш башталды" icon="wrench" onPress={() => set(c.id, 'serving')} disabled={busy} style={styles.b2} />}
              {c.status === 'serving' && <Button title="⏸ Жооп күтөм" variant="outline" onPress={() => set(c.id, 'hold')} disabled={busy} style={styles.b2} />}
              {c.status === 'hold' && <Button title="▶ Жооп келди — улантуу" onPress={() => set(c.id, 'serving')} disabled={busy} style={styles.b2} />}
              {c.status !== 'called' && <Button title="✅ Оңдоо даяр — алып кетсин" onPress={() => set(c.id, 'ready')} disabled={busy} style={styles.b2} />}
              {c.status !== 'called' && <Button title="Бүттү, ошол замат алып кетти" variant="outline" onPress={() => set(c.id, 'done')} disabled={busy} style={styles.b2} />}
              {c.status === 'called' && <Button title="Кайра чакыруу" variant="outline" onPress={() => set(c.id, 'called')} disabled={busy} style={styles.b2} />}
              {c.status === 'called' && <Button title="Келген жок" variant="outline" onPress={() => set(c.id, 'skipped')} disabled={busy} style={styles.b2} />}
              {leaving !== c.id && <Button title="🚲 Оңдотпой алып кетти" variant="outline" onPress={() => { setLeaving(c.id); setReason(''); }} disabled={busy} style={styles.b2} />}
            </View>
            {leaving === c.id && (
              <View style={styles.leave}>
                <Text style={styles.lbl}>Эмне үчүн оңдотпой кетти?</Text>
                <View style={styles.row}>
                  {LEFT_REASONS.map((r) => (
                    <Chip key={r} label={r} active={reason === r} onPress={() => setReason(reason === r ? '' : r)} />
                  ))}
                </View>
                <TextInput style={styles.in} value={reason} onChangeText={setReason} maxLength={120} placeholder="Же өзүңүз жазыңыз (мисалы: баасы 3500 сом, ойлонот)" placeholderTextColor={colors.muted} accessibilityLabel="Себеби" />
                <View style={styles.row}>
                  <Button title="Жок" variant="outline" onPress={() => setLeaving(null)} style={{ flex: 1 }} />
                  <Button title="Жазуу" onPress={() => run(async () => { await markLeft(c.id, reason); setLeaving(null); })} disabled={busy || !reason.trim()} style={{ flex: 2 }} />
                </View>
              </View>
            )}
          </View>
        );
      })}

      <Button
        title={board?.closed ? 'Кезек жабык (уборка)' : full ? `Сизде ${MAX_ACTIVE} кардар — бирөөсүн бүтүрүңүз` : waiting ? 'Кийинкини чакыруу' : 'Кезекте эч ким жок'}
        icon="account-arrow-right"
        onPress={() => run(() => callNext(master.branch, master))}
        disabled={busy || !waiting || full || !!board?.closed}
      />

      <Text style={styles.line}>
        {board?.closed ? 'Эртеңки кезекте' : 'Күтүп жатат'}: <Text style={{ fontWeight: '900' }}>{waiting}</Text>
        {board?.done ? ` · бүгүн бүттү: ${board.done}` : ''}
        {board?.left ? ` · оңдотпой кетти: ${board.left}` : ''}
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
      <Text style={styles.muted}>📱 колдонмодон · 🏪 точкадан (офлайн). {`Кезек ${board?.closeHour ?? 20}:00дө жабылат, күтүп жаткандар эртеңкиге жылат.`}</Text>

      {left.length > 0 && (
        <View style={styles.leftBox}>
          <Text style={styles.lbl}>🚲 Бүгүн оңдотпой алып кеткендер: {left.length}</Text>
          {left.map((l) => (
            <View key={l.id} style={styles.wait}>
              <Text style={styles.wNum}>{l.number}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.line}>
                  {qServiceLabel(l.service)}
                  {l.note ? ` · ${l.note}` : ''}
                </Text>
                <Text style={[styles.line, { color: '#B91C1C', fontWeight: '700' }]}>Себеби: {l.leftReason || '—'}</Text>
              </View>
              {!!l.phone && (
                <Pressable onPress={() => Linking.openURL(`tel:${l.phone}`).catch(() => {})} accessibilityRole="link">
                  <Text style={styles.phone}>📞 {l.phone}</Text>
                </Pressable>
              )}
            </View>
          ))}
          <Text style={styles.muted}>Кийин чалып, кайра чакырса болот.</Text>
        </View>
      )}

      {given && (
        <View style={styles.given}>
          <Text style={styles.curL}>Кардарга айтыңыз{given.later ? ' (эртеңки кезек)' : ''}:</Text>
          <Text style={[styles.curN, { color: colors.text }]}>{given.number}</Text>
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
          <TextInput style={styles.in} value={phone} onChangeText={setPhone} maxLength={20} keyboardType="phone-pad" placeholder="Телефон: +996 700 123 456" placeholderTextColor={colors.muted} accessibilityLabel="Кардардын телефону" />
          <TextInput style={styles.in} value={name} onChangeText={setName} maxLength={60} placeholder="Кардардын аты (милдеттүү эмес)" placeholderTextColor={colors.muted} accessibilityLabel="Кардардын аты" />
          <Text style={styles.muted}>Аты жана телефону экранга чыкпайт.</Text>
          <View style={styles.row}>
            <Button title="Жок" variant="outline" onPress={() => setAdding(false)} style={{ flex: 1 }} />
            <Button
              title="Номер берүү"
              icon="ticket-confirmation"
              disabled={busy || (!!phone && !phoneOk(phone))}
              style={{ flex: 2 }}
              onPress={() =>
                run(async () => {
                  const r = await addOffline(master.branch, svc, name, note, phone);
                  setGiven({ number: r.number, later: !!board?.closed });
                  setAdding(false);
                  setNote('');
                  setName('');
                  setPhone('');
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
    <ReadyList branch={master.branch} tick={tick} />
    </>
  );
}

const styles = StyleSheet.create({
  h: { fontWeight: '900', color: colors.text, fontSize: 16 },
  lbl: { fontWeight: '800', color: colors.text },
  line: { color: colors.text, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 12 },
  night: { color: '#1E3A8A', backgroundColor: '#DBEAFE', borderRadius: radius.md, padding: 10, fontWeight: '700' },
  note: { color: colors.text, fontSize: 15, fontWeight: '800' },
  phone: { color: colors.primary, fontSize: 15, fontWeight: '800', marginTop: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: '100%' },
  b2: { flexGrow: 1, flexBasis: '45%' },
  cur: { gap: 8, borderRadius: radius.md, padding: 12 },
  curTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  curL: { fontWeight: '900' },
  curN: { fontSize: 44, fontWeight: '900' },
  wait: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 },
  wNum: { fontWeight: '900', fontSize: 18, color: colors.primary, minWidth: 44 },
  leave: { gap: 8, backgroundColor: '#fff', borderRadius: radius.md, padding: 10, borderWidth: 1, borderColor: '#FCA5A5' },
  leftBox: { gap: 6, backgroundColor: '#FEF2F2', borderRadius: radius.md, padding: 10 },
  given: { alignItems: 'center', gap: 4, backgroundColor: '#FEF9C3', borderRadius: radius.md, padding: 12 },
  add: { gap: 8, backgroundColor: colors.bg, borderRadius: radius.md, padding: 10 },
  in: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text, backgroundColor: '#fff' },
});
