import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useChatUnread } from '../../hooks/useChatUnread';
import { Link, router } from 'expo-router';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReviewsCarousel, StatsRow } from '../../components/HomeSections';
import { MyRentalCard } from '../../components/rent/MyRentalCard';
import { RateCard } from '../../components/repair/RateCard';
import { InstallBanner } from '../../components/InstallApp';
import { ProductGrid } from '../../components/ProductGrid';
import { PromoCarousel } from '../../components/PromoCarousel';
import { SkeletonGrid } from '../../components/Skeleton';
import { SectionTitle } from '../../components/ui';
import { RentBikeGrid } from '../../components/RentBikeGrid';
import { useUnread } from '../../lib/useUnread';
import { colors, radius } from '../../config/theme';
import { useCatalog } from '../../context/CatalogContext';
import { useContent } from '../../context/ContentContext';
import type { IconName } from '../../data/products';
import { TKey, useT } from '../../i18n';
import { LangSwitch } from '../../components/LangSwitch';
import { WebPushPrompt } from '../../components/WebPushPrompt';

// Башкы беттеги негизги бөлүмдөр
const HOME_TILES: { key: string; label: TKey; icon: IconName; color: string; href: string | { pathname: string; params?: Record<string, string> } }[] = [
  { key: 'ebike', label: 'cat.ebike', icon: 'bicycle-electric', color: '#2E7D32', href: { pathname: '/catalog', params: { category: 'ebike' } } },
  { key: 'products', label: 'home.products', icon: 'view-grid', color: '#0284C7', href: '/catalog' },
  { key: 'rent', label: 'tab.rent', icon: 'key-variant', color: '#0F766E', href: '/rent' },
  { key: 'outcall', label: 'tab.outcall', icon: 'car-side', color: '#7C3AED', href: { pathname: '/repair', params: { mode: 'outcall' } } },
  { key: 'repair', label: 'tab.repair', icon: 'wrench', color: '#EA580C', href: { pathname: '/repair', params: { mode: 'shop' } } },
  { key: 'masters', label: 'masters.title', icon: 'account-hard-hat', color: '#B45309', href: '/masters' },
];

const LOGO = require('../../../assets/brand/logo.png');

export default function Home() {
  const chatUnread = useChatUnread();
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const { products, promos, loading, refresh } = useCatalog();
  const { settings, reviews, rentals, refreshContent, outcall, sections } = useContent();
  // Дүкөндүн коңгуроосу: жалпы жаңылыктар гана
  const unread = useUnread(true, true, false);
  // Башкы бетте 8 товар жетиштүү (калганы — каталогдо); көп сүрөт телефонду жайлатат
  const popular = products.filter((p) => p.popular).slice(0, 8);
  const onSale = products.filter((p) => p.oldPrice && p.oldPrice > p.price);
  const activePromos = promos.filter((p) => p.active);
  const showSkeleton = loading && products.length === 0;

  const all = (
    <Link href="/catalog" style={styles.link}>
      {t('common.allArrow')}
    </Link>
  );

  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: 96 }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => {
            refresh();
            refreshContent();
          }} />}
    >
      {/* Логотип жана издөө */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        {/* Логотип ортодо + ураан; солдо 🔔 🔍, оңдо тил */}
        <View style={styles.headerRow}>
          <View style={styles.side}>
            <Pressable style={styles.iconBtn} onPress={() => router.push('/news')} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('news.title')}>
              <MaterialCommunityIcons name="bell-outline" size={23} color={colors.text} />
              {unread > 0 && (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>{unread > 9 ? '9+' : unread}</Text>
                </View>
              )}
            </Pressable>
            <Pressable
              style={styles.iconBtn}
              onPress={() => router.push({ pathname: '/catalog', params: { search: '1' } })}
              hitSlop={6}
              accessibilityRole="search"
              accessibilityLabel={t('common.search')}
            >
              <MaterialCommunityIcons name="magnify" size={24} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.brand}>
            <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="Jorgo Eco Service" />
            <Text style={styles.slogan} numberOfLines={2}>
              {t('home.slogan')}
            </Text>
          </View>
          <View style={[styles.side, { flexDirection: 'column', alignItems: 'flex-end', zIndex: 20 }]}>
            <LangSwitch />
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Pressable style={styles.iconBtn} onPress={() => router.push('/chat')} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('chat.admin')}>
                <MaterialCommunityIcons name="chat-processing-outline" size={23} color="#7C3AED" />
                {chatUnread > 0 && (
                  <View style={styles.bellBadge}>
                    <Text style={styles.bellBadgeText}>{chatUnread > 9 ? '9+' : chatUnread}</Text>
                  </View>
                )}
              </Pressable>
              {/* Меню (аккаунт, баланс, ижараларым, жөндөөлөр) — башкы беттен бир басуу менен */}
              <Pressable style={[styles.iconBtn, { backgroundColor: colors.primary }]} onPress={() => router.push('/account')} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('acc.menu')}>
                <MaterialCommunityIcons name="account-circle-outline" size={24} color="#fff" />
              </Pressable>
            </View>
          </View>
        </View>
      </View>

      <View style={styles.body}>
        <WebPushPrompt />
        <InstallBanner />
        <RateCard />
        <MyRentalCard />
        <StatsRow stats={settings.stats} />

        <PromoCarousel promos={activePromos} />

        <SectionTitle>{t('home.categories')}</SectionTitle>
        <View style={styles.cats}>
          {HOME_TILES.map((c) => {
            // Админ выездди өчүрсө — плитка калат, бирок «убактылуу жеткиликсиз» деп көрүнөт
            const off = (c.key === 'outcall' && !outcall.enabled) || (c.key === 'repair' && !sections.repair.enabled) || (c.key === 'rent' && !sections.rent.enabled);
            return (
              <Pressable key={c.key} style={[styles.cat, off && { opacity: 0.6 }]} onPress={() => router.push(c.href as never)} accessibilityRole="button">
                <View style={[styles.catIcon, { backgroundColor: (off ? '#94A3B8' : c.color) + '1A' }]}>
                  <MaterialCommunityIcons name={off ? (c.key === 'outcall' ? 'car-off' : c.key === 'rent' ? 'key-remove' : 'wrench-clock') : c.icon} size={28} color={off ? '#64748B' : c.color} />
                </View>
                <Text style={styles.catText} numberOfLines={2}>
                  {t(c.label)}
                </Text>
                {off && (
                  <Text style={{ fontSize: 10, fontWeight: '700', color: '#B91C1C', textAlign: 'center' }} numberOfLines={2}>
                    {t('rm.outcallPaused')}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
        {/* Кардар өз электровелосипедин сатат: жарыя берүү */}
        <Pressable style={[styles.sell, !sections.sell.enabled && { backgroundColor: '#64748B' }]} onPress={() => router.push('/sell')} accessibilityRole="button">
          <View style={styles.sellIcon}>
            <MaterialCommunityIcons name="tag-heart" size={28} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sellTitle}>{t('ls.tile')}</Text>
            <Text style={styles.sellSub}>{sections.sell.enabled ? t('ls.tileSub') : t('sec.off.sell')}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={26} color="#fff" />
        </Pressable>

        {onSale.length > 0 && (
          <>
            <SectionTitle right={all}>{t('home.onSale')}</SectionTitle>
            <ProductGrid products={onSale.slice(0, 6)} />
          </>
        )}

        <SectionTitle right={all}>{t('home.popular')}</SectionTitle>
        {showSkeleton ? <SkeletonGrid count={4} /> : <ProductGrid products={popular} />}

        {rentals.length > 0 && (
          <>
            <SectionTitle
              right={
                <Link href="/rent" style={styles.link}>
                  {t('common.allArrow')}
                </Link>
              }
            >
              {t('rent.homeBikes')}
            </SectionTitle>
            <RentBikeGrid bikes={[...rentals].sort((a, b) => Number(b.available) - Number(a.available)).slice(0, 4)} />
          </>
        )}

        <SectionTitle>{t('home.reviews')}</SectionTitle>
        {reviews.length > 0 && <ReviewsCarousel reviews={reviews} />}
        <Pressable style={styles.reviewBtn} onPress={() => router.push('/review')} accessibilityRole="button">
          <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 15 }}>{t('rv.cta')}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sell: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#0F766E', borderRadius: radius.lg, padding: 14 },
  sellIcon: { width: 50, height: 50, borderRadius: 25, backgroundColor: 'rgba(255,255,255,.18)', alignItems: 'center', justifyContent: 'center' },
  sellTitle: { color: '#fff', fontSize: 17, fontWeight: '900' },
  sellSub: { color: '#CCFBF1', fontSize: 12.5, marginTop: 2 },
  header: { zIndex: 10, backgroundColor: colors.card, paddingHorizontal: 16, paddingBottom: 8, gap: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', zIndex: 10 },
  side: { width: 96, flexDirection: 'row', alignItems: 'center', gap: 6 },
  brand: { flex: 1, alignItems: 'center' },
  logo: { width: 120, height: 64 },
  slogan: { fontSize: 12, fontWeight: '700', color: colors.primary, textAlign: 'center', marginTop: 2 },
  iconBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  reviewBtn: { alignSelf: 'stretch', alignItems: 'center', borderWidth: 1.5, borderColor: colors.primary, borderStyle: 'dashed', borderRadius: 14, paddingVertical: 12 },
  bellBadge: { position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  bellBadgeText: { color: '#fff', fontSize: 10, fontWeight: '900' },
  body: { padding: 16, gap: 14 },
  link: { color: colors.primary, fontWeight: '700' },
  repair: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.ink, borderRadius: radius.lg, padding: 16 },
  rentCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.primary, borderRadius: radius.lg, padding: 16 },
  repairIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  repairTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  repairText: { color: '#D1D5DB', fontSize: 13, marginTop: 2 },
  cats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cat: { flexBasis: '30%', flexGrow: 1, backgroundColor: colors.card, borderRadius: radius.md, padding: 10, alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.border },
  catRent: { flexBasis: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: colors.primary, borderColor: colors.primary },
  rentTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  rentSub: { color: colors.primarySoft, fontSize: 12 },
  catIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  catText: { fontSize: 12, fontWeight: '600', color: colors.text, textAlign: 'center' },
});
