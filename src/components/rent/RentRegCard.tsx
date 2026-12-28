import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../config/theme';
import { docsReady, useAccount } from '../../context/AccountContext';
import { useT } from '../../i18n';

// Ижара бөлүмүндө: ижарага катталуунун абалы. Дүкөндөн сатып алуу үчүн каттоо жөнөкөй (Gmail),
// ижара үчүн документтер өзүнчө — ушул карточкадан.
export function RentRegCard() {
  const { t } = useT();
  const { ready, profile } = useAccount();
  if (!ready) return null;
  const filled = docsReady(profile);
  const verified = filled && !!profile?.verified;
  if (verified) {
    return (
      <View style={[styles.card, styles.ok]}>
        <MaterialCommunityIcons name="shield-check" size={22} color={colors.primary} />
        <Text style={[styles.title, { color: colors.primary, flex: 1 }]}>{t('rr.done')}</Text>
      </View>
    );
  }
  return (
    <Pressable style={[styles.card, filled ? styles.wait : styles.todo]} onPress={() => router.push('/account/rent-register')} accessibilityRole="button">
      <MaterialCommunityIcons name={filled ? 'timer-sand' : 'card-account-details-outline'} size={26} color={filled ? '#B45309' : '#fff'} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.title, !filled && { color: '#fff' }]}>{t('rr.title')}</Text>
        <Text style={[styles.sub, !filled && { color: 'rgba(255,255,255,0.9)' }]}>{filled ? t('rr.pending') : t('rr.sub')}</Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={24} color={filled ? colors.muted : '#fff'} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, padding: 14, borderWidth: 1 },
  todo: { backgroundColor: colors.primary, borderColor: colors.primary },
  wait: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  ok: { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft, paddingVertical: 10 },
  title: { fontSize: 16, fontWeight: '800', color: colors.text },
  sub: { fontSize: 13, color: colors.muted, lineHeight: 18 },
});
