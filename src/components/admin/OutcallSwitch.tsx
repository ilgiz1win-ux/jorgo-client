import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { useContent } from '../../context/ContentContext';

// Админ: выезд кызматын убактылуу өчүрүү / кайра күйгүзүү.
// Өчүк кезде кардарга «Выезд временно недоступен» деп чыгат, выезд заказ бере албайт (сервер да кабыл албайт).
export function OutcallSwitch() {
  const { outcall, saveOutcall } = useContent();
  const [draft, setNote] = useState<string | null>(null);
  const note = draft ?? outcall.note;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const on = outcall.enabled;

  const save = async (enabled: boolean, n = note) => {
    setBusy(true);
    setErr(null);
    try {
      await saveOutcall({ enabled, note: n });
      setNote(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ката кетти');
    }
    setBusy(false);
  };

  return (
    <View style={[styles.card, { borderColor: on ? '#BBF7D0' : '#FECACA', backgroundColor: on ? '#F0FDF4' : '#FEF2F2' }]}>
      <View style={styles.row}>
        <MaterialCommunityIcons name={on ? 'car-side' : 'car-off'} size={24} color={on ? colors.success : colors.danger} />
        <View style={{ flex: 1 }}>
          <Text style={styles.h}>Выезд: {on ? 'иштеп жатат' : 'өчүрүлгөн'}</Text>
          <Text style={styles.sub}>{on ? 'Кардарлар мастерди үйүнө чакыра алат.' : 'Кардарларга «Выезд временно недоступен» деп чыгат, выезд заказ бере албайт. Точкага алып келүү иштей берет.'}</Text>
        </View>
        <Switch
          value={on}
          disabled={busy}
          onValueChange={(v) => save(v)}
          trackColor={{ true: colors.success, false: colors.border }}
          accessibilityLabel="Выездди күйгүзүү же өчүрүү"
        />
      </View>
      {!on && (
        <View style={{ gap: 6 }}>
          <Text style={styles.sub}>Кардарга көрүнө турган себеп (милдеттүү эмес):</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Мисалы: Кышында выезд жок, 1-мартта кайра башталат"
            placeholderTextColor={colors.muted}
            style={styles.input}
            maxLength={300}
          />
          {note.trim() !== outcall.note.trim() && (
            <Pressable onPress={() => save(false)} disabled={busy} style={styles.btn} accessibilityRole="button">
              <Text style={{ color: '#fff', fontWeight: '800' }}>{busy ? '…' : 'Себепти сактоо'}</Text>
            </Pressable>
          )}
        </View>
      )}
      {!!err && <Text style={{ color: colors.danger, fontWeight: '700' }}>{err}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: 1, padding: 14, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  h: { fontSize: 16, fontWeight: '900', color: colors.text },
  sub: { color: colors.muted, fontSize: 13 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text },
  btn: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: 10, alignItems: 'center' },
});
