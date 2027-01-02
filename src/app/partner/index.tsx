import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text } from 'react-native';
import { RequireAccount } from '../../components/account/RequireAccount';
import { PartnerBankCard } from '../../components/rent/PartnerBankCard';
import { PartnerPayModeCard, PartnerPlanCard } from '../../components/rent/PartnerPlanCard';
import { PartnerReportView } from '../../components/rent/PartnerReportView';
import { colors } from '../../config/theme';
import { useAccount } from '../../context/AccountContext';
import { useT } from '../../i18n';
import { fetchPartnerReport, PartnerReport } from '../../lib/partnerEarnings';

// Ижарага берүүчүнүн эсеби: велосипеддер, жума / ай, Jorgo'дон төлөмдөр (скриншот менен)
export default function PartnerPage() {
  const { t } = useT();
  return (
    <>
      <Stack.Screen options={{ title: t('pe.title') }} />
      <RequireAccount next="/partner">
        <Report />
      </RequireAccount>
    </>
  );
}

function Report() {
  const { profile } = useAccount();
  const [r, setR] = useState<PartnerReport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!profile) return;
    fetchPartnerReport(profile.id).then(setR).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [profile]);
  useFocusEffect(load);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 12 }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
      <PartnerPlanCard />
      {!!profile && <PartnerBankCard ownerId={profile.id} />}
      {!!profile && <PartnerPayModeCard ownerId={profile.id} />}
      {err ? <Text style={{ color: colors.danger }}>{err}</Text> : r ? <PartnerReportView r={r} /> : <ActivityIndicator color={colors.primary} />}
    </ScrollView>
  );
}
