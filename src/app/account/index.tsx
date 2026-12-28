import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar, MenuGroup, MenuRow } from '../../components/account/MenuGroup';
import { Button } from '../../components/ui';
import { colors } from '../../config/theme';
import { docsReady, useAccount } from '../../context/AccountContext';
import { useT } from '../../i18n';
import { useIsMaster } from '../../hooks/useIsMaster';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { fmtSom, myBalance } from '../../lib/wallet';
import { ChatButton } from '../../components/chat/ChatButton';
import { MyRentalCard } from '../../components/rent/MyRentalCard';

// Меню: профиль, документтер, ижаралар, билдирмелер, төлөм, жөндөөлөр
export default function AccountMenu() {
  const { t } = useT();
  const { profile, ready } = useAccount();
  const isMaster = useIsMaster(true);
  const [balance, setBalance] = useState<number | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (profile) myBalance().then(setBalance).catch(() => setBalance(null));
    }, [profile]),
  );

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.user}>
        <Avatar name={profile?.fullName || (profile ? '' : t('acc.guest'))} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.name}>{profile ? profile.fullName || profile.phone || profile.email : t('acc.guest')}</Text>
          <Text style={styles.phone}>{profile ? [profile.phone, profile.email].filter(Boolean).join(' · ') : t('acc.guestSub')}</Text>
        </View>
      </View>

      {ready && !profile && <Button title={t('acc.signIn')} icon="login" onPress={() => router.push('/account/login')} />}

      {profile && (
        <MenuGroup title={t('rr.shop')}>
          <MenuRow first icon="account-outline" label={t('acc.profile')} onPress={() => router.push('/account/profile')} />
          <MenuRow icon="wallet" label={t('w.menu', { v: balance === null ? '…' : fmtSom(balance) })} sub={t('w.menuSub')} onPress={() => router.push('/wallet')} />
          <MenuRow icon="tag-outline" label={t('ls.mine')} onPress={() => router.push({ pathname: '/sell', params: { tab: 'mine' } })} />
          <MenuRow icon="star-outline" label={t('rv.title')} onPress={() => router.push('/review')} />
        </MenuGroup>
      )}

      {profile && (
        <MenuGroup title={t('rr.group')}>
          <MenuRow
            first
            icon="card-account-details-outline"
            label={t('rr.title')}
            sub={docsReady(profile) ? (profile.verified ? t('acc.verified') : t('acc.notVerified')) : t('rr.sub')}
            onPress={() => router.push('/account/rent-register')}
          />
          <MenuRow icon="bicycle-electric" label={t('acc.myRents')} onPress={() => router.push('/account/rentals')} />
          <MenuRow icon="cash-multiple" label={t('pe.title')} sub={t('pe.menuSub')} onPress={() => router.push('/partner')} />
        </MenuGroup>
      )}

      <MyRentalCard />
      <ChatButton />

      <MenuGroup>
        <MenuRow first icon="account-hard-hat" label={isMaster ? t('mp.title') : t('mp.entry')} sub={isMaster ? undefined : t('mp.entrySub')} onPress={() => router.push(isMaster ? '/master' : '/master-panel')} />
      </MenuGroup>

      <MenuGroup>
        <MenuRow first icon="bell-outline" label={t('acc.notifications')} onPress={() => router.push('/account/notifications')} />
        <MenuRow icon="wallet-outline" label={t('acc.payments')} onPress={() => router.push('/account/payments')} />
        <MenuRow icon="package-variant-closed" label={t('acc.orders')} onPress={() => router.push('/orders')} />
        <MenuRow icon="cog-outline" label={t('acc.settings')} onPress={() => router.push('/account/settings')} />
      </MenuGroup>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 16, paddingBottom: 40 },
  user: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 4 },
  name: { fontSize: 20, fontWeight: '800', color: colors.text },
  phone: { fontSize: 14, color: colors.muted },
});
