import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { OwnerPanel, RenterPanel } from '../../components/rent/RentPickup';
import { Button, Card } from '../../components/ui';
import { colors, radius } from '../../config/theme';
import { useAccount } from '../../context/AccountContext';
import { TKey, useT } from '../../i18n';
import { formatPrice, openWhatsApp } from '../../lib/format';
import { cityOf, deleteListing, fetchListing, Listing, setListingStatus } from '../../lib/listings';

const confirm = (text: string, yes: string, no: string): Promise<boolean> => {
  if (Platform.OS === 'web') return Promise.resolve(typeof window !== 'undefined' && window.confirm(text));
  return new Promise((resolve) =>
    Alert.alert('', text, [
      { text: no, style: 'cancel', onPress: () => resolve(false) },
      { text: yes, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
};
const digits = (p: string) => {
  const d = p.replace(/\D/g, '');
  return d.length === 9 ? `996${d}` : d.startsWith('0') ? `996${d.slice(1)}` : d;
};

// Бир жарыя: сүрөттөр, видео, баасы, сатуучуга чалуу / WhatsApp
export default function ListingView() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useT();
  const { profile } = useAccount();
  const { width } = useWindowDimensions();
  const w = Math.min(width, 480);
  const [l, setL] = useState<Listing | null | undefined>(undefined);
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  // Ижара колдонмо аркылуу жүрүп жатса — «Бош / Ижарада» абалын брондоо башкарат
  const [renting, setRenting] = useState(false);

  const load = useCallback(() => {
    fetchListing(String(id)).then(setL).catch(() => setL(null));
  }, [id]);
  useEffect(load, [load]);

  if (l === undefined) return <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />;
  if (l === null) return <Text style={{ textAlign: 'center', marginTop: 40, color: colors.muted }}>{t('ls.empty')}</Text>;

  const mine = profile?.id === l.userId;
  const isRent = l.kind === 'rent';
  const stLabel = isRent && l.status === 'sold' ? t('pr.st.sold') : isRent && l.status === 'active' ? t('pr.st.active') : t(`ls.st.${l.status}` as TKey);
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch {
      // эскертүү жок — кайра жүктөйбүз
    }
    setBusy(false);
    load();
  };

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      <Stack.Screen options={{ title: l.title }} />
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIdx(Math.round(e.nativeEvent.contentOffset.x / w))}
        style={{ width: w, alignSelf: 'center' }}
      >
        {l.photos.map((u) => (
          <Image key={u} source={{ uri: u }} style={{ width: w, height: w, backgroundColor: colors.bg }} resizeMode="cover" />
        ))}
      </ScrollView>
      {l.photos.length > 1 && (
        <View style={styles.dots}>
          {l.photos.map((u, i) => (
            <View key={u} style={[styles.dot, i === idx && styles.dotOn]} />
          ))}
        </View>
      )}

      <View style={{ padding: 16, gap: 12 }}>
        {(mine || l.status !== 'active') && <Text style={styles.status}>{stLabel}</Text>}
        {mine && l.status === 'rejected' && !!l.note && <Text style={{ color: colors.danger }}>{l.note}</Text>}
        <Text style={styles.price}>
          {formatPrice(l.price)}
          {isRent && l.period ? <Text style={{ fontSize: 18, color: colors.muted }}> / {t(`pr.p.${l.period}` as TKey)}</Text> : null}
        </Text>
        <Text style={styles.title}>{l.title}</Text>
        <Text style={styles.city}>📍 {cityOf(l)}</Text>
        <Text style={styles.date}>{new Date(l.createdAt).toLocaleDateString('ru-RU')}</Text>

        {!!l.video && (
          <Pressable style={styles.video} onPress={() => Linking.openURL(l.video!).catch(() => {})} accessibilityRole="button">
            <MaterialCommunityIcons name="play-circle" size={34} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>{t('ls.watch').replace('▶ ', '')}</Text>
          </Pressable>
        )}

        {!!l.description && (
          <Card>
            <Text style={{ color: colors.text, fontSize: 15, lineHeight: 22 }}>{l.description}</Text>
          </Card>
        )}

        {!mine && isRent && <RenterPanel listing={l} />}

        {!mine && !isRent && l.status === 'active' && (
          <View style={{ gap: 10 }}>
            <Button title={`${t('ls.call')} · ${l.phone}`} icon="phone" onPress={() => Linking.openURL(`tel:${l.phone.replace(/[^\d+]/g, '')}`).catch(() => {})} />
            <Button title="WhatsApp" icon="whatsapp" variant="whatsapp" onPress={() => openWhatsApp(t(isRent ? 'pr.waMsg' : 'ls.waMsg', { t: l.title }), digits(l.phone)).catch(() => {})} />
          </View>
        )}

        {!mine && (
          <>
            <Text style={styles.safety}>⚠️ {t(isRent ? 'pr.safety' : 'ls.safety')}</Text>
            <Pressable onPress={() => router.push({ pathname: '/repair', params: { mode: 'shop' } })} accessibilityRole="link">
              <Text style={{ color: colors.primary, fontWeight: '800' }}>{t('ls.checkCta')}</Text>
            </Pressable>
          </>
        )}

        {mine && isRent && l.status !== 'rejected' && <OwnerPanel listing={l} onChanged={load} onRenting={setRenting} />}

        {mine && (
          <View style={{ gap: 10, marginTop: 6 }}>
            {busy ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <>
                {l.status === 'active' && !renting && <Button title={isRent ? t('pr.rented') : t('ls.markSold')} variant="outline" onPress={() => act(() => setListingStatus(l.id, 'sold'))} />}
                {(l.status === 'sold' || l.status === 'hidden') && !renting && <Button title={t('ls.relist')} icon="refresh" variant="outline" onPress={() => act(() => setListingStatus(l.id, 'active'))} />}
                <Button
                  title={t('ls.delete')}
                  variant="outline"
                  onPress={async () => {
                    if (!(await confirm(t('ls.deleteConfirm'), t('acc.yes'), t('acc.cancel')))) return;
                    setBusy(true);
                    await deleteListing(l.id).catch(() => {});
                    router.replace({ pathname: '/sell', params: { tab: 'mine' } });
                  }}
                />
              </>
            )}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 10 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.border },
  dotOn: { width: 20, backgroundColor: colors.primary },
  status: { alignSelf: 'flex-start', backgroundColor: colors.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, fontWeight: '800', color: colors.text, overflow: 'hidden' },
  price: { fontSize: 28, fontWeight: '900', color: colors.primary },
  title: { fontSize: 19, fontWeight: '800', color: colors.text },
  city: { fontSize: 15, fontWeight: '800', color: colors.text },
  date: { fontSize: 13, color: colors.muted },
  video: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#111827', borderRadius: radius.lg, paddingVertical: 14 },
  safety: { fontSize: 12.5, color: colors.muted, lineHeight: 18 },
});
