import { Platform } from 'react-native';
import { SUPABASE_URL } from '../config/backend';
import { supabase } from './supabase';

// Сайт аркылуу push-билдирме (веб-push). Android'де Chrome'до дароо иштейт;
// iPhone'до — сайт «Башкы экранга» кошулуп, ошол сөлөкөттөн ачылганда гана (iOS 16.4+).

export type WebPushState =
  | 'unsupported' // бул браузер push билбейт
  | 'ios-install' // iPhone: адегенде башкы экранга кошуу керек
  | 'default' // уруксат сурала элек
  | 'denied' // колдонуучу тыюу салган
  | 'granted'; // уруксат бар (жазылган)

const isBrowser = () => Platform.OS === 'web' && typeof window !== 'undefined' && typeof navigator !== 'undefined';
const isIOS = () => isBrowser() && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const isStandalone = () =>
  isBrowser() && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

export function webPushState(): WebPushState {
  if (!isBrowser() || !supabase) return 'unsupported';
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!ok) return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported';
  const p = Notification.permission;
  return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'default';
}

const FN_URL = () => `${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/web-push`;

function b64ToBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const raw = atob((b64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function subscribeAndSave(): Promise<void> {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const res = await fetch(FN_URL());
    const { publicKey } = (await res.json()) as { publicKey?: string };
    if (!publicKey) throw new Error('push сервери даяр эмес');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
  }
  const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  const { error } = await supabase!.rpc('register_web_push', { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth });
  if (error) throw new Error(error.message);
}

// Баскыч басылганда: уруксат сурап, жазылат. Жыйынтыгында жаңы абалды кайтарат.
export async function enableWebPush(): Promise<WebPushState> {
  const st = webPushState();
  if (st === 'unsupported' || st === 'ios-install' || st === 'denied') return st;
  const p = st === 'granted' ? 'granted' : await Notification.requestPermission();
  if (p !== 'granted') return p === 'denied' ? 'denied' : 'default';
  await subscribeAndSave();
  return 'granted';
}

// Уруксат мурунтан бар болсо, үн чыгарбай кайра жазылат (мисалы, кардар кирген соң — аккаунтуна байлансын)
export async function syncWebPush(): Promise<void> {
  if (webPushState() !== 'granted') return;
  try {
    await subscribeAndSave();
  } catch {
    // интернет жок же сервер даяр эмес — кийинки жолу
  }
}
