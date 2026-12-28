import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { RENT_MIN_DAYS } from '../../data/rentals';
import { RentRequest, returnRent } from '../../lib/rentRequests';
import { fmtSom } from '../../lib/wallet';
import { Button, Chip, Field } from '../ui';

// Велосипед кайтарылды: абалы жана зыян (электроника 50%, механика 100%, жоголгон 100%, батарея акысыз)
export function RentReturnForm({ r, onDone, onCancel, balance }: { r: RentRequest; onDone: (charged: number) => void; onCancel: () => void; balance?: number | null }) {
  const [el, setEl] = useState('');
  const [mech, setMech] = useState('');
  const [lost, setLost] = useState('');
  const [battery, setBattery] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const n = (v: string) => Math.max(0, parseInt(v.replace(/\D/g, ''), 10) || 0);
  // Келишимдеги прайс (4.1): басса механика суммасына жана эскертүүгө кошулат
  const PRICE: [string, number][] = [
    ['Прокол', 300],
    ['Восьмерка (дөңгөлөк ийилген)', 1500],
    ['Переключатель сынган', 600],
    ['Отургуч (седло) айрылган', 1000],
    ['Кулпу / фара жоголду', 1000],
  ];
  const addPrice = (name: string, sum: number) => {
    setMech(String(n(mech) + sum));
    setNote((x) => (x ? `${x}, ${name}` : name));
  };
  const restDays = r.billing ? Math.max(0, RENT_MIN_DAYS - (r.chargedDays ?? 0)) : 0;
  const rest = restDays * (r.dailyPrice ?? 0);
  const dmg = Math.round(n(el) * 0.5) + n(mech) + n(lost);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const charged = await returnRent(r.id, { electronics: n(el), mechanics: n(mech), lost: n(lost), battery, note: note.trim() });
      onDone(charged);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m.includes('admin_rent_return') ? 'SQL иштетиле элек (027).' : m);
    }
    setBusy(false);
  };
  return (
    <View style={styles.payBox}>
      <Text style={{ fontWeight: '900', color: colors.text, fontSize: 15 }}>🔧 Кандай абалда алып келди?</Text>
      <Field label="Электроника бузулду — баасы (кардар 50% төлөйт)" value={el} onChangeText={setEl} keyboardType="number-pad" placeholder="0" />
      <Text style={styles.rowLabel}>Прайс (басса кошулат):</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {PRICE.map(([name, sum]) => (
          <Chip key={name} label={`${name} · ${sum}`} active={false} onPress={() => addPrice(name, sum)} />
        ))}
      </View>
      <Field label="Механика бузулду — баасы (кардар толук төлөйт)" value={mech} onChangeText={setMech} keyboardType="number-pad" placeholder="0" />
      <Field label={`Жоголду — баасы (толук)${r.bikeValue ? ` · велосипед ${fmtSom(r.bikeValue)}` : ''}`} value={lost} onChangeText={setLost} keyboardType="number-pad" placeholder="0" />
      <View style={styles.verifyRow}>
        <MaterialCommunityIcons name="battery-sync" size={18} color={colors.primary} />
        <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>Батарея алмаштырылды (акысыз)</Text>
        <Switch value={battery} onValueChange={setBattery} trackColor={{ true: colors.primary, false: colors.border }} />
      </View>
      <Field label="Эскертүү" value={note} onChangeText={setNote} placeholder="Мисалы: арткы тормоз сынган" />
      <View style={{ gap: 2, backgroundColor: colors.bg, borderRadius: radius.md, padding: 10 }}>
        {rest > 0 && <Text style={{ color: colors.text }}>Минимум {RENT_MIN_DAYS} күн: дагы {restDays} күн × {fmtSom(r.dailyPrice ?? 0)} = <Text style={{ fontWeight: '800' }}>{fmtSom(rest)}</Text></Text>}
        {dmg > 0 && <Text style={{ color: colors.text }}>Зыян: <Text style={{ fontWeight: '800' }}>{fmtSom(dmg)}</Text></Text>}
        <Text style={{ color: colors.danger, fontWeight: '800' }}>Балансынан алынат: {fmtSom(rest + dmg)}</Text>
        {balance != null && (
          <Text style={{ color: balance - rest - dmg < 0 ? colors.danger : colors.success, fontWeight: '900', fontSize: 15 }}>
            {balance - rest - dmg < 0 ? `Карыз калат: ${fmtSom(-(balance - rest - dmg))}` : `Балансында калат: ${fmtSom(balance - rest - dmg)}`}
          </Text>
        )}
        {!!r.deposit && <Text style={{ color: colors.muted, fontSize: 12 }}>Депозит {fmtSom(r.deposit)} — колго берилген. Велосипед бузулбаса кайтарылат; зыян болсо ошондон кармаса болот (4.3).</Text>}
      </View>
      {err && <Text style={{ color: colors.danger }}>{err}</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Жокко чыгаруу" variant="outline" style={{ flex: 1 }} onPress={onCancel} />
        <Button title="Кабыл алдым" icon="check" style={{ flex: 1 }} disabled={busy} onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  payBox: { gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  rowLabel: { color: colors.muted, fontSize: 13 },
  verifyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
