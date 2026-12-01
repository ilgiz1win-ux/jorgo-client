import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase';
import { syncWebPush } from './webPush';

// Телефонго келүүчү push-билдирмелер (APK/iOS колдонмодо гана; сайтта иштебейт)

if (Platform.OS !== 'web') {
  // Колдонмо ачык турганда да билдирме жогору жактан чыксын
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

let lastToken: string | null = null;
// Акыркы катталуунун абалы (Жөндөөлөрдө көрүнөт): эмне үчүн билдирме келбей жатканын табуу үчүн
let lastStatus = '';
export const pushStatus = () => lastStatus;
const errText = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));

// Уруксат сурап, токенди серверге жазат. Кардар кирген соң кайра чакырылат — токен аккаунтка байланат.
export async function registerPush(): Promise<string> {
  if (Platform.OS === 'web') {
    await syncWebPush();
    return (lastStatus = 'web');
  }
  if (!supabase) return (lastStatus = 'демо режим');
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Jorgo',
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#2E7D32',
      });
    }
    let perm = await Notifications.getPermissionsAsync();
    if (perm.status !== 'granted' && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    if (perm.status !== 'granted') return (lastStatus = `уруксат жок (${perm.status})`);
  } catch (e) {
    return (lastStatus = `уруксат катасы: ${errText(e)}`);
  }
  try {
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    if (!lastToken) lastToken = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
  } catch (e) {
    return (lastStatus = `токен катасы: ${errText(e)}`);
  }
  const { error } = await supabase.rpc('register_push_token', { p_token: lastToken, p_platform: Platform.OS });
  if (error) return (lastStatus = `сервер катасы: ${error.message}`);
  return (lastStatus = `ok ✓ ${lastToken.slice(0, 26)}…`);
}
