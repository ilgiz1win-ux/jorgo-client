import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { fetchReadyList, getStorageCfg, pickup, qServiceLabel, ReadyRow, saveStorageCfg, shortDate, StorageCfg } from '../../lib/queue';
import { Button, Card } from '../ui';

// Оңдоо даяр, кардар алып кете элек: мөөнөтү, сактоо акысы, телефону. branch '' — бардык точкалар (админ).
export function ReadyList({ branch, admin, tick }: { branch: string; admin?: boolean; tick?: number }) {
  const [rows, setRows] = useState<ReadyRow[]>([]);
  const [cfg, setCfg] = useState<StorageCfg | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [fd, setFd] = useState('');
  const [pd, setPd] = useState('');
  const load = useCallback(() => {
    fetchReadyList(branch).then(setRows).catch((e) => setMsg(e instanceof Error ? e.message : String(e)));
    getStorageCfg().then(setCfg).catch(() => {});
  }, [branch]);
  useEffect(() => {
    load();
    const i = setInterval(load, 60000);
    return () => clearInterval(i);
  }, [load, tick]);
  const overdue = rows.filter((r) => r.fee > 0).length;
  if (!rows.length && !admin) return null;
  return (
    <Card style={{ gap: 8 }}>
      <Text style={styles.h}>
        📦 Даяр, алып кете элек: {rows.length}
        {overdue ? <Text style={{ color: colors.danger }}> · мөөнөтү өткөн: {overdue}</Text> : null}
      </Text>
      {cfg && (
        <Text style={styles.muted}>
          Оңдоо даяр болгондон {cfg.freeDays} күн акысыз сакталат, андан кийин күнүнө {cfg.perDay} сом. Акча Jorgo кассасына / эсебине гана.
        </Text>
      )}
      {rows.map((r) => {
        const late = r.fee > 0;
        return (
          <View key={r.id} style={[styles.row, late && styles.late]}>
            <Text style={[styles.num, late && { color: colors.danger }]}>{r.number}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.line} numberOfLines={2}>
                {qServiceLabel(r.service)}
                {r.note ? ` · ${r.note}` : ''}
                {r.name ? ` · ${r.name}` : ''}
                {!branch ? ` · 📍 ${r.branch}` : ''}
              </Text>
              <Text style={[styles.line, { fontWeight: '800', color: late ? colors.danger : colors.success }]}>
                {late ? `⚠️ Мөөнөтү ${shortDate(r.freeUntil)} бүткөн · сактоо акысы: ${r.fee} сом` : `✅ Даяр ${shortDate(r.readyAt)} · ${shortDate(r.freeUntil)} чейин акысыз`}
              </Text>
              {!!r.phone && (
                <Pressable onPress={() => Linking.openURL(`tel:${r.phone}`).catch(() => {})} accessibilityRole="link">
                  <Text style={styles.phone}>📞 {r.phone}</Text>
                </Pressable>
              )}
              {ask === r.id ? (
                <View style={styles.btns}>
                  <Button title="Жок" variant="outline" onPress={() => setAsk(null)} style={{ flex: 1 }} />
                  <Button
                    title={r.fee ? `${r.fee} сом алдым — берилди` : 'Берилди'}
                    disabled={busy}
                    style={{ flex: 2 }}
                    onPress={async () => {
                      setBusy(true);
                      setMsg(null);
                      try {
                        const f = await pickup(r.id);
                        setMsg(`✅ ${r.number} берилди${f ? ` · сактоо акысы ${f} сом` : ''}`);
                      } catch (e) {
                        setMsg(e instanceof Error ? e.message : 'Ката');
                      }
                      setAsk(null);
                      setBusy(false);
                      load();
                    }}
                  />
                </View>
              ) : (
                <Button title="🚲 Кардар алып кетти" variant="outline" onPress={() => setAsk(r.id)} />
              )}
            </View>
          </View>
        );
      })}
      {!rows.length && <Text style={styles.muted}>Азыр алып кетүүнү күткөн велосипед жок.</Text>}
      {admin && cfg &&
        (edit ? (
          <View style={styles.edit}>
            <Text style={styles.lbl}>Канча күн акысыз?</Text>
            <TextInput style={styles.in} value={fd} onChangeText={setFd} keyboardType="number-pad" accessibilityLabel="Акысыз күн" />
            <Text style={styles.lbl}>Андан кийин күнүнө канча сом?</Text>
            <TextInput style={styles.in} value={pd} onChangeText={setPd} keyboardType="number-pad" accessibilityLabel="Күнүнө сом" />
            <View style={styles.btns}>
              <Button title="Жок" variant="outline" onPress={() => setEdit(false)} style={{ flex: 1 }} />
              <Button
                title="Сактоо"
                style={{ flex: 2 }}
                onPress={async () => {
                  try {
                    await saveStorageCfg({ freeDays: Number(fd), perDay: Number(pd) });
                    setEdit(false);
                    load();
                  } catch (e) {
                    setMsg(e instanceof Error ? e.message : 'Ката');
                  }
                }}
              />
            </View>
          </View>
        ) : (
          <Button title="⚙️ Сактоо шарттары" variant="outline" onPress={() => { setFd(String(cfg.freeDays)); setPd(String(cfg.perDay)); setEdit(true); }} />
        ))}
      {!!msg && <Text style={{ fontWeight: '700', color: msg.startsWith('✅') ? colors.success : colors.danger }}>{msg}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  h: { fontWeight: '900', color: colors.text, fontSize: 16 },
  lbl: { fontWeight: '800', color: colors.text },
  line: { color: colors.text, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 12 },
  phone: { color: colors.primary, fontSize: 15, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  late: { backgroundColor: '#FEF2F2', borderRadius: radius.md, padding: 8, borderTopWidth: 0 },
  num: { fontWeight: '900', fontSize: 24, color: colors.success, minWidth: 52 },
  btns: { flexDirection: 'row', gap: 8 },
  edit: { gap: 6, backgroundColor: colors.bg, borderRadius: radius.md, padding: 10 },
  in: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text, backgroundColor: '#fff' },
});
