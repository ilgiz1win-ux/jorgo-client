import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { useContent } from '../../context/ContentContext';
import { TKey, useT } from '../../i18n';
import { formatPrice } from '../../lib/format';
import { fetchListings, Listing } from '../../lib/listings';

// Ижара бетинде: партнерлор ижарага берген велосипеддер (жарыя катары — кардар ээсине түз кайрылат).
// Админ «Партнерлордун ижарасы» бөлүмүн өчүрсө — бул блок толугу менен жашырылат.
export function PartnerRentals() {
  const { t } = useT();
  const { sections } = useContent();
  const on = sections.partnerRent.enabled;
  const [items, setItems] = useState<Listing[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!on) return;
      fetchListings('rent')
        .then((l) => setItems(l.filter((x) => x.status === 'active')))
        .catch(() => setItems([]));
    }, [on]),
  );

  if (!on) return null;
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.head}>
        <View style={styles.icon}>
          <MaterialCommunityIcons name="handshake" size={28} color="#0F766E" />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.title}>{t('pr.title')}</Text>
          <Text style={styles.sub}>{t('pr.sub')}</Text>
        </View>
      </View>

      {items.length === 0 ? (
        <Text style={styles.empty}>{t('pr.empty')}</Text>
      ) : (
        <View style={styles.grid}>
          {items.map((l) => (
            <Pressable key={l.id} style={styles.card} onPress={() => router.push({ pathname: '/sell/[id]', params: { id: l.id } })} accessibilityRole="button">
              <Image source={{ uri: l.photos[0] }} resizeMethod="resize" style={styles.photo} resizeMode="cover" />
              {!!l.video && (
                <View style={styles.video}>
                  <MaterialCommunityIcons name="play-circle" size={16} color="#fff" />
                </View>
              )}
              <View style={{ padding: 10, gap: 2 }}>
                <Text style={styles.price}>
                  {formatPrice(l.price)}
                  {l.period ? <Text style={{ fontSize: 12, color: colors.muted }}> / {t(`pr.p.${l.period}` as TKey)}</Text> : null}
                </Text>
                <Text style={styles.name} numberOfLines={2}>
                  {l.title}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}

      <Pressable style={styles.give} onPress={() => router.push({ pathname: '/sell/new', params: { kind: 'rent' } })} accessibilityRole="button">
        <View style={{ flex: 1 }}>
          <Text style={styles.giveTitle}>{t('pr.give')}</Text>
          <Text style={styles.giveSub}>{t('pr.giveSub')}</Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={26} color="#fff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, borderWidth: 1, borderColor: colors.border, marginTop: 6 },
  icon: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#CCFBF1', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '900', color: colors.text },
  sub: { fontSize: 12.5, color: colors.muted },
  empty: { color: colors.muted, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { width: '47.8%', backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  photo: { width: '100%', aspectRatio: 1, backgroundColor: colors.bg },
  video: { position: 'absolute', right: 8, top: 8, backgroundColor: 'rgba(0,0,0,.55)', borderRadius: 999, padding: 4 },
  price: { fontSize: 16, fontWeight: '900', color: '#0F766E' },
  name: { fontSize: 13.5, fontWeight: '600', color: colors.text },
  give: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#0F766E', borderRadius: radius.lg, padding: 14 },
  giveTitle: { color: '#fff', fontSize: 16, fontWeight: '900' },
  giveSub: { color: '#CCFBF1', fontSize: 12.5, marginTop: 2 },
});
