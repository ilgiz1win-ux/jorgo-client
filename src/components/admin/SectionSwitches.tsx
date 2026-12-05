import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { useContent } from '../../context/ContentContext';
import type { SectionKey } from '../../data/content';
import type { IconName } from '../../data/products';
import { OutcallSwitch } from './OutcallSwitch';

const ROWS: { key: SectionKey; title: string; icon: IconName; offIcon: IconName; on: string; off: string; ph: string }[] = [
  { key: 'repair', title: 'Оңдоо (точкага алып келүү)', icon: 'wrench', offIcon: 'wrench-clock', on: 'Кардарлар точкага оңдоого жазыла алат.', off: 'Кардарлар оңдоого жазыла албайт.', ph: 'Мисалы: Майрам күндөрү оңдоо жок' },
  { key: 'rent', title: 'Ижара', icon: 'bicycle-electric', offIcon: 'bicycle', on: 'Кардарлар велосипед ижарага ала алат.', off: 'Жаңы ижара өтүнмөлөрү кабыл алынбайт.', ph: 'Мисалы: Бош велосипед жок, 10-декабрдан кайра' },
  { key: 'partnerRent', title: 'Партнерлордун ижарасы (жарыя)', icon: 'handshake', offIcon: 'handshake-outline', on: 'Партнерлор велосипедин ижарага бере алат, кардарлар «Ижара» бетинде көрөт.', off: 'Партнерлордун ижарасы колдонмодон жашырылат.', ph: '' },
  { key: 'sell', title: 'Велосипед сатуу (жарыялар)', icon: 'tag-heart', offIcon: 'tag-off', on: 'Кардарлар жарыя бере алат.', off: 'Жаңы жарыя берилбейт (мурункулары көрүнө берет).', ph: 'Мисалы: Бөлүм жаңыланып жатат' },
];

// Админ: кызматтарды убактылуу өчүрүү / кайра күйгүзүү. Өчүк бөлүм кардардын колдонмосунан жашырылат (сервер да кабыл албайт).
export function SectionSwitches() {
  const { sections, saveSections } = useContent();
  const [drafts, setDrafts] = useState<Partial<Record<SectionKey, string>>>({});
  const [busy, setBusy] = useState<SectionKey | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const save = async (key: SectionKey, enabled: boolean, note = drafts[key] ?? sections[key].note) => {
    setBusy(key);
    setErr(null);
    try {
      await saveSections({ ...sections, [key]: { enabled, note } });
      setDrafts((d) => ({ ...d, [key]: undefined }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ката кетти');
    }
    setBusy(null);
  };

  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.group}>⚙️ КЫЗМАТТАР: КҮЙГҮЗҮҮ / ӨЧҮРҮҮ</Text>
      <OutcallSwitch />
      {ROWS.map((r) => {
        const on = sections[r.key].enabled;
        const note = drafts[r.key] ?? sections[r.key].note;
        return (
          <View key={r.key} style={[styles.card, { borderColor: on ? '#BBF7D0' : '#FECACA', backgroundColor: on ? '#F0FDF4' : '#FEF2F2' }]}>
            <View style={styles.row}>
              <MaterialCommunityIcons name={on ? r.icon : r.offIcon} size={24} color={on ? colors.success : colors.danger} />
              <View style={{ flex: 1 }}>
                <Text style={styles.h}>
                  {r.title}: {on ? 'иштеп жатат' : 'өчүрүлгөн'}
                </Text>
                <Text style={styles.sub}>{on ? r.on : `${r.off} Кардардын колдонмосунан бул бөлүм жашырылат.`}</Text>
              </View>
              <Switch value={on} disabled={busy === r.key} onValueChange={(v) => save(r.key, v)} trackColor={{ true: colors.success, false: colors.border }} accessibilityLabel={r.title} />
            </View>
            {!on && r.key !== 'repair' && r.key !== 'partnerRent' && (
              <View style={{ gap: 6 }}>
                <Text style={styles.sub}>Себеп (бул бөлүмдү эски шилтеме менен ачкан кардарга көрүнөт, милдеттүү эмес):</Text>
                <TextInput value={note} onChangeText={(v) => setDrafts((d) => ({ ...d, [r.key]: v }))} placeholder={r.ph} placeholderTextColor={colors.muted} style={styles.input} maxLength={300} />
                {note.trim() !== sections[r.key].note.trim() && (
                  <Pressable onPress={() => save(r.key, false, note)} disabled={busy === r.key} style={styles.btn} accessibilityRole="button">
                    <Text style={{ color: '#fff', fontWeight: '800' }}>{busy === r.key ? '…' : 'Себепти сактоо'}</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        );
      })}
      {!!err && <Text style={{ color: colors.danger, fontWeight: '700' }}>{err}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { fontSize: 12, fontWeight: '900', color: colors.muted, letterSpacing: 1 },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: 14, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  h: { fontSize: 16, fontWeight: '900', color: colors.text },
  sub: { color: colors.muted, fontSize: 13 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text },
  btn: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: 10, alignItems: 'center' },
});
