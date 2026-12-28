import { Redirect, Stack, usePathname } from 'expo-router';
import { APP_VARIANT } from '../../config/variant';
import { ActivityIndicator, Linking, Platform, Text, View } from 'react-native';
import { Button } from '../../components/ui';
import { AdminLogin } from '../../components/admin/AdminLogin';
import { AdminSidebar } from '../../components/admin/AdminSidebar';
import { useWide } from '../../components/admin/useWide';
import { canOpen, homeOf } from '../../components/admin/sections';
import { adminColors, colors } from '../../config/theme';
import { AdminAuthProvider, useAdminAuth } from '../../context/AdminAuthContext';

// Кардардын сайты: панель /panel/ ичинде, кардар колдонмосу анын бир деңгээл жогорусунда
const appUrl = () => (Platform.OS === 'web' && typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname.split('/panel')[0]}/master` : null);

function MasterMoved({ onLogout }: { onLogout: () => void }) {
  const url = appUrl();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}>
      <Text style={{ fontSize: 40 }}>👨‍🔧</Text>
      <Text style={{ fontSize: 18, fontWeight: '900', textAlign: 'center', color: colors.text }}>Мастер панели кардардын колдонмосуна көчтү</Text>
      <Text style={{ textAlign: 'center', color: colors.muted }}>Jorgo колдонмосун (же сайтты) ачып, «Аккаунт» → «Мастер панели» бөлүмүнөн ушул эле Gmail менен кириңиз.</Text>
      {url && <Button title="Мастер панелин ачуу" icon="open-in-new" onPress={() => Linking.openURL(url)} />}
      <Button title="Чыгуу" icon="logout" variant="outline" onPress={onLogout} />
    </View>
  );
}

function Gate() {
  const { ready, authed, role, master, logout } = useAdminAuth();
  const wide = useWide();
  const path = usePathname();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (!authed) return <AdminLogin />;
  // Мастер панели кардардын колдонмосунда: мастер ошол жактан өз Gmail'и менен кирет
  if (master && APP_VARIANT === 'admin') return <MasterMoved onLogout={logout} />;
  if (master && (path === '/admin' || path === '/admin/' || path === '/admin/my-work')) return <Redirect href="/master" />;
  // Ижара админи — ижара панелине, дүкөн админи — дүкөн панелине гана
  const isHome = path === '/admin' || path === '/admin/' || path === '/';
  if ((role === 'rent' || role === 'branch') && isHome) return <Redirect href={homeOf(role, !!master)} />;
  if (!isHome && !canOpen(role, path)) return <Redirect href={homeOf(role, !!master)} />;
  const stack = (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: adminColors.header },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: colors.bg },
        headerBackTitle: 'Артка',
      }}
    >
      <Stack.Screen name="index" options={{ title: role === 'shop' ? 'Дүкөн панели' : 'Админ панель' }} />
      <Stack.Screen name="ijara" options={{ title: 'Ижара панели' }} />
      <Stack.Screen name="rent-register" options={{ title: 'Ижарага каттоо' }} />
      <Stack.Screen name="scan" options={{ title: 'QR сканер' }} />
      <Stack.Screen name="bike-repairs" options={{ title: master ? 'Менин ремонттарым' : 'Ремонт эсеби' }} />
      <Stack.Screen name="my-work" options={{ title: master ? `👨‍🔧 ${master.name}` : 'Менин ишим' }} />
      <Stack.Screen name="master-work" options={{ title: 'Мастерлердин иши' }} />
      <Stack.Screen name="product/[id]" options={{ title: 'Товар' }} />
      <Stack.Screen name="promos" options={{ title: 'Акциялар' }} />
      <Stack.Screen name="services" options={{ title: 'Оңдоо кызматтары' }} />
      <Stack.Screen name="masters" options={{ title: 'Мастерлер' }} />
      <Stack.Screen name="master/[id]" options={{ title: 'Мастердин аккаунту' }} />
      <Stack.Screen name="chats" options={{ title: 'Чат: кардарлар жана мастерлер' }} />
      <Stack.Screen name="chat/[userId]" options={{ title: 'Чат' }} />
      <Stack.Screen name="assistant" options={{ title: 'ИИ жардамчы' }} />
      <Stack.Screen name="wallets" options={{ title: 'Кардарлардын балансы' }} />
      <Stack.Screen name="contract/[id]" options={{ title: 'Ижара келишими' }} />
      <Stack.Screen name="finance" options={{ title: 'Каржы жана абал' }} />
      <Stack.Screen name="branches" options={{ title: 'Точкалар' }} />
      <Stack.Screen name="orders" options={{ title: 'Заказдар' }} />
      <Stack.Screen name="customers" options={{ title: 'Кардарлар' }} />
      <Stack.Screen name="customer/[id]" options={{ title: 'Кардар' }} />
      <Stack.Screen name="repairs" options={{ title: 'Оңдоо жана выезд заказдары' }} />
      <Stack.Screen name="applications" options={{ title: 'Мастер болом дегендер' }} />
      <Stack.Screen name="stats" options={{ title: 'Статистика' }} />
      <Stack.Screen name="rentals" options={{ title: 'Аренда' }} />
      <Stack.Screen name="rent-requests" options={{ title: 'Ижара өтүнмөлөрү' }} />
      <Stack.Screen name="rent-terms" options={{ title: 'Ижаранын шарттары' }} />
      <Stack.Screen name="listings" options={{ title: 'Кардарлардын жарыялары' }} />
      <Stack.Screen name="partners" options={{ title: 'Партнерлорго төлөм' }} />
      <Stack.Screen name="partner/[id]" options={{ title: 'Партнердун эсеби' }} />
      <Stack.Screen name="notifications" options={{ title: 'Билдирмелер' }} />
      <Stack.Screen name="broadcast" options={{ title: 'Билдирме жөнөтүү' }} />
      <Stack.Screen name="admins" options={{ title: 'Админдер' }} />
      <Stack.Screen name="home" options={{ title: 'Башкы бет' }} />
      <Stack.Screen name="reviews" options={{ title: 'Пикирлер' }} />
      <Stack.Screen name="gallery" options={{ title: 'Галерея: чейин / кийин' }} />
    </Stack>
  );
  if (!wide) return stack;
  // Ноутбук: сол жакта меню, оң жакта бөлүм
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      <AdminSidebar />
      <View style={{ flex: 1 }}>{stack}</View>
    </View>
  );
}

export default function AdminLayout() {
  // Кардарлардын колдонмосунда админ панель жок — ал өзүнчө дарек/колдонмо (APP_VARIANT=admin)
  if (APP_VARIANT !== 'admin') return <Redirect href="/" />;
  return (
    <AdminAuthProvider>
      <Gate />
    </AdminAuthProvider>
  );
}
