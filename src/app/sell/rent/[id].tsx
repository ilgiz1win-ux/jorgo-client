import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { LoginForm } from '../../../components/account/LoginForm';
import { RentSteps } from '../../../components/account/RentOnboarding';
import { RentAskAdmin } from '../../../components/account/RentAskAdmin';
import { Button, Card } from '../../../components/ui';
import { colors } from '../../../config/theme';
import { docsReady, useAccount } from '../../../context/AccountContext';
import { useT } from '../../../i18n';
import { dailyOf, fetchListing } from '../../../lib/listings';
import { bookListing } from '../../../lib/rentPickup';
import { fmtSom } from '../../../lib/wallet';

// Партнердун велосипедин ижарага алуу — Jorgo'нун ижарасындагыдай каттоо:
// 1) кирүү / катталуу  2) паспорт, селфи, туугандар  3) брондоо → дарек жана карта
export default function PartnerRentGate() {
  const { t } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, profile } = useAccount();
  const [err, setErr] = useState<string | null>(null);
  const [lowBal, setLowBal] = useState(false);
  const started = useRef(false);
  const docsOk = docsReady(profile);

  useEffect(() => {
    if (!profile || !docsOk || started.current) return;
    started.current = true;
    bookListing(String(id), { name: profile.fullName, phone: profile.phone }).then(async (r) => {
      if (r.ok) return router.replace({ pathname: '/sell/[id]', params: { id: String(id) } });
      started.current = false;
      if (r.error === 'balance') {
        const l = await fetchListing(String(id)).catch(() => null);
        setLowBal(true);
        return setErr(t('pk.errBal', { m: l ? fmtSom(dailyOf(l) * 7) : '' }));
      }
      setErr(r.error === 'not_available' ? t('pk.errBusy') : r.error === 'too_many' ? t('pk.errMany') : r.error === 'blocked' ? t('checkout.blocked') : r.error === 'disabled' ? t('sec.off.rent') : r.error === 'docs' ? t('rent.docsNeeded') : t('chat.error'));
    });
  }, [profile, docsOk, id, t]);

  let body;
  if (!ready) body = <ActivityIndicator color={colors.primary} style={{ marginTop: 60 }} />;
  else if (!profile)
    body = (
      <View style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <RentSteps step={1} />
        </View>
        <LoginForm onDone={() => {}} subtitle={t('rent.loginSub')} />
      </View>
    );
  else if (!docsOk) body = <RentAskAdmin />;
  else
    body = (
      <View style={{ padding: 16, gap: 12 }}>
        <RentSteps step={3} />
        {err ? (
          <Card style={{ gap: 12, alignItems: 'center' }}>
            <Text style={{ color: colors.danger, fontWeight: '700', textAlign: 'center' }}>{err}</Text>
            {lowBal && <Button title={t('w.title')} icon="wallet-plus" onPress={() => router.push('/wallet')} />}
            <Button title={t('nav.back')} icon="arrow-left" variant="outline" onPress={() => router.replace({ pathname: '/sell/[id]', params: { id: String(id) } })} />
          </Card>
        ) : (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 30 }} />
        )}
      </View>
    );

  return (
    <>
      <Stack.Screen options={{ title: t('rent.checkout') }} />
      {body}
    </>
  );
}
