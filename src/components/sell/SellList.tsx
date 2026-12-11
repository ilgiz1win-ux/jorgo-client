import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Chip } from '../ui';
import { colors, radius } from '../../config/theme';
import { useAccount } from '../../context/AccountContext';
import { useContent } from '../../context/ContentContext';
import { TKey, useT } from '../../i18n';
import { formatPrice } from '../../lib/format';
import { cityOf, fetchListings, fetchMyListings, getListingSettings, Listing, ListingSettings } from '../../lib/listings';

// Кардарлардын «Велосипедимди сатам» жарыялары: баары / меники
export function SellList() {
  const { t } = useT();
  const { profile } = useAccount();
  const { sections } = useContent();
  const sellOn = sections.sell.enabled;
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'all' | 'mine'>(params.tab === 'mine' ? 'mine' : 'all');
  const [items, setItems] = useState<Listing[] | null>(null);
  const [cfg, setCfg] = useState<ListingSettings | null>(null);
  const [city, setCity] = useState<string | null>(null);
  // Жарыялар бар шаарлар (көбү биринчи)
  const cities = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of items ?? []) m.set(cityOf(l), (m.get(cityOf(l)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ c, n }));
  }, [items]);
  const shown = (items ?? []).filter((l) => tab === 'mine' || !city || cityOf(l) === city);

  const load = useCallback(async () => {
    getListingSettings().then(setCfg).catch(() => {});
    try {
      setItems(tab === 'mine' ? (profile ? await fetchMyListings(profile.id) : []) : await fetchListings());
    } catch {
      setItems([]);
    }
  }, [tab, profile]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
      <Pressable style={[styles.cta, !sellOn && { backgroundColor: '#64748B' }]} disabled={!sellOn} onPress={() => router.push('/sell/new')} accessibilityRole="button">
        <View style={styles.ctaIcon}>
          <MaterialCommunityIcons name="camera-plus" size={28} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.ctaTitle}>{t('ls.new')}</Text>
          <Text style={styles.ctaSub}>{sellOn ? t('ls.tileSub') : t('sec.off.sell') + (sections.sell.note ? ` · ${sections.sell.note}` : '')}</Text>
        </View>
        {sellOn && cfg?.free && <Text style={styles.free}>{t('ls.free')}</Text>}
      </Pressable>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label={t('ls.all')} active={tab === 'all'} onPress={() => setTab('all')} />
        <Chip label={t('ls.mine')} active={tab === 'mine'} onPress={() => setTab('mine')} />
      </View>

      {tab === 'all' && cities.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 8 }}>
          <Chip label={`📍 ${t('ct.all')}`} active={!city} onPress={() => setCity(null)} />
          {cities.map(({ c, n }) => (
            <Chip key={c} label={`${c} · ${n}`} active={city === c} onPress={() => setCity(c)} />
          ))}
        </ScrollView>
      )}

      {items === null ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 30 }} />
      ) : shown.length === 0 ? (
        <Text style={styles.empty}>{tab === 'mine' ? t('ls.emptyMine') : city ? t('ct.empty', { c: city }) : t('ls.empty')}</Text>
      ) : (
        <View style={styles.grid}>
          {shown.map((l) => (
            <Pressable key={l.id} style={styles.card} onPress={() => router.push({ pathname: '/sell/[id]', params: { id: l.id } })} accessibilityRole="button">
              <View>
                <Image source={{ uri: l.photos[0] }} resizeMethod="resize" style={[styles.photo, l.status === 'sold' && { opacity: 0.5 }]} resizeMode="cover" />
                {!!l.video && (
                  <View style={styles.videoTag}>
                    <MaterialCommunityIcons name="play-circle" size={16} color="#fff" />
                  </View>
                )}
                {(tab === 'mine' || l.status === 'sold') && <Text style={styles.status}>{l.kind === 'rent' && l.status === 'sold' ? t('pr.st.sold') : l.kind === 'rent' && l.status === 'active' ? t('pr.st.active') : t(`ls.st.${l.status}` as TKey)}</Text>}
                {l.kind === 'rent' && <Text style={styles.kind}>🔑 {t('pr.badge')}</Text>}
              </View>
              <View style={{ padding: 10, gap: 2 }}>
                <Text style={styles.price}>
                  {formatPrice(l.price)}
                  {l.kind === 'rent' && l.period ? <Text style={{ fontSize: 12, color: colors.muted }}> / {t(`pr.p.${l.period}` as TKey)}</Text> : null}
                </Text>
                <Text style={styles.name} numberOfLines={2}>
                  {l.title}
                </Text>
                <Text style={styles.city} numberOfLines={1}>
                  📍 {cityOf(l)}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  cta: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.primary, borderRadius: radius.lg, padding: 14 },
  ctaIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,.18)', alignItems: 'center', justifyContent: 'center' },
  ctaTitle: { color: '#fff', fontSize: 17, fontWeight: '900' },
  ctaSub: { color: '#DCFCE7', fontSize: 12.5, marginTop: 2 },
  free: { backgroundColor: '#D9F99D', color: '#14532D', fontWeight: '900', fontSize: 12, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 30, fontSize: 15 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { width: '47.8%', backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  photo: { width: '100%', aspectRatio: 1, backgroundColor: colors.bg },
  videoTag: { position: 'absolute', right: 8, top: 8, backgroundColor: 'rgba(0,0,0,.55)', borderRadius: 999, padding: 4 },
  kind: { position: 'absolute', left: 8, top: 8, backgroundColor: '#0F766E', color: '#fff', fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  status: { position: 'absolute', left: 8, bottom: 8, backgroundColor: 'rgba(255,255,255,.95)', fontSize: 11, fontWeight: '800', color: colors.text, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  price: { fontSize: 17, fontWeight: '900', color: colors.primary },
  name: { fontSize: 13.5, fontWeight: '600', color: colors.text },
  city: { fontSize: 12, color: colors.muted, fontWeight: '600', marginTop: 2 },
});
