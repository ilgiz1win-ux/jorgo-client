import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Redirect, Tabs, usePathname } from 'expo-router';
import { View, type ColorValue } from 'react-native';
import { CartTabIcon } from '../../components/CartTabIcon';
import { FloatingWhatsApp } from '../../components/FloatingWhatsApp';
import { colors } from '../../config/theme';
import { APP_VARIANT } from '../../config/variant';
import { useCart } from '../../context/CartContext';
import { useContent } from '../../context/ContentContext';
import type { IconName } from '../../data/products';
import { useIsMaster } from '../../hooks/useIsMaster';
import { useMasterNewJobs } from '../../hooks/useMasterNewJobs';
import { useT } from '../../i18n';

const icon =
  (name: IconName) =>
  ({ color, size }: { color: ColorValue; size: number }) => <MaterialCommunityIcons name={name} color={color as string} size={size} />;

// «＋ Сатуу» табы: жашыл тегерек ичинде плюс
function SellTabIcon({ focused }: { focused: boolean; color: ColorValue; size: number }) {
  return (
    <View style={{ width: 46, height: 46, borderRadius: 23, marginTop: -16, borderWidth: 3, borderColor: '#fff', backgroundColor: focused ? colors.primaryDark : colors.primary, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 }}>
      <MaterialCommunityIcons name="plus" size={30} color="#fff" />
    </View>
  );
}

export default function TabsLayout() {
  const { count } = useCart();
  const { t } = useT();
  const isMaster = useIsMaster();
  // Админ бөлүмдү өчүрсө — анын табы жашырылат
  const { sections, outcall } = useContent();
  const rentOn = sections.rent.enabled;
  const outcallOn = outcall.enabled;
  const sellOn = sections.sell.enabled;
  const newJobs = useMasterNewJobs(isMaster);
  // Ижара бөлүмү дүкөндөн өзүнчө: ал жерде дүкөндүн менюсу жана WhatsApp баскычы көрүнбөйт
  const path = usePathname();
  const inRent = path === '/rent';
  // Мастердин табында WhatsApp баскычы керек эмес
  const hideWa = inRent || path === '/master';
  // Админ колдонмо дароо админ панелден ачылат
  if (APP_VARIANT === 'admin') return <Redirect href="/admin" />;
  return (
    <View style={{ flex: 1 }}>
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        // Табдар көбөйдү (7): аттары батсын
        tabBarLabelStyle: { fontSize: 10.5 },
        headerStyle: { backgroundColor: colors.primary },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '700' },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      {/* Мастер кирсе — колдонмо мастер режимине өтөт: дүкөндүн табдары жашырылат, «Мастер» табы биринчи (кардарга жашырылган) */}
      <Tabs.Screen name="master" options={{ title: t('mp.tab'), href: isMaster ? '/master' : null, tabBarIcon: icon('account-hard-hat'), tabBarBadge: newJobs > 0 ? newJobs : undefined, tabBarBadgeStyle: { backgroundColor: colors.danger } }} />
      <Tabs.Screen name="index" options={{ title: t('tab.home'), headerShown: false, tabBarIcon: icon('home'), href: isMaster ? null : undefined }} />
      <Tabs.Screen name="catalog" options={{ title: t('tab.catalog'), tabBarIcon: icon('view-grid'), href: isMaster ? null : undefined }} />
      <Tabs.Screen name="rent" options={{ title: t('tab.rent'), headerShown: false, tabBarStyle: { display: 'none' }, tabBarIcon: icon('bicycle-electric'), href: rentOn && !isMaster ? undefined : null }} />
      {/* «＋ Сатуу» ортодо: сол жагында 3 таб, оң жагында 3 таб */}
      <Tabs.Screen name="sale" options={{ title: t('ls.tab'), headerTitle: t('ls.title'), tabBarIcon: SellTabIcon, href: sellOn && !isMaster ? undefined : null }} />
      {/* Выезд табы: админ выездди өчүрсө — жашырылат (оңдоого башкы беттеги «Оңдоо» плиткасынан кирет) */}
      <Tabs.Screen
        name="repair"
        options={{ title: t('tab.outcall'), headerTitle: outcallOn ? t('tab.outcall') : t('tab.repair'), tabBarIcon: icon('car-side'), href: outcallOn ? undefined : null }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          title: t('tab.cart'),
          tabBarIcon: CartTabIcon,
          href: isMaster ? null : undefined,
          tabBarBadge: count > 0 ? count : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.accent },
        }}
      />
      <Tabs.Screen name="contacts" options={{ title: t('tab.contacts'), tabBarIcon: icon('phone') }} />
    </Tabs>
      {/* Ылдыйкы меню (болжол менен 50px) үстүндө */}
      {!hideWa && <FloatingWhatsApp bottomOffset={66} />}
    </View>
  );
}
