import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { RentOnboarding } from '../../components/account/RentOnboarding';
import { RequireAccount } from '../../components/account/RequireAccount';
import { Button } from '../../components/ui';
import { colors } from '../../config/theme';
import { docsReady, useAccount } from '../../context/AccountContext';
import { useT } from '../../i18n';

// Ижарага катталуу — дүкөндүн каттоосунан өзүнчө: паспорт, селфи, туугандар (бир жолу).
// Толтурулса — абалы: текшерүүдө же ырасталды.
export default function RentRegister() {
  return (
    <RequireAccount next="/account/rent-register">
      <Body />
    </RequireAccount>
  );
}

function Body() {
  const { t } = useT();
  const { profile } = useAccount();
  if (!docsReady(profile)) return <RentOnboarding />;
  const ok = !!profile?.verified;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <View style={[styles.status, ok ? styles.ok : styles.wait]}>
        <MaterialCommunityIcons name={ok ? 'shield-check' : 'timer-sand'} size={44} color={ok ? colors.primary : '#B45309'} />
        <Text style={styles.title}>{ok ? t('rr.done') : t('acc.notVerified')}</Text>
        {!ok && <Text style={styles.sub}>{t('rr.pending')}</Text>}
        <Text style={styles.name}>
          {profile?.fullName} · {profile?.phone}
        </Text>
      </View>
      <Button title={t('rr.choose')} icon="bicycle-electric" onPress={() => router.replace('/rent')} />
      <Button title={t('rr.edit')} icon="folder-account-outline" variant="outline" onPress={() => router.push('/account/documents')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  status: { alignItems: 'center', gap: 8, borderRadius: 24, padding: 24, borderWidth: 1 },
  ok: { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft },
  wait: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  title: { fontSize: 20, fontWeight: '900', color: colors.text, textAlign: 'center' },
  sub: { fontSize: 14, color: colors.muted, textAlign: 'center', lineHeight: 20 },
  name: { fontSize: 14, color: colors.text, fontWeight: '700', marginTop: 4 },
});
