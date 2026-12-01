import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../config/theme';
import { useToast } from '../context/ToastContext';
import { useT } from '../i18n';
import { enableWebPush, webPushState, WebPushState } from '../lib/webPush';
import { Button } from './ui';

const LATER_KEY = 'jorgo.webPushLater';
const LATER_DAYS = 3;

function askedRecently() {
  try {
    return Date.now() - Number(localStorage.getItem(LATER_KEY) || 0) < LATER_DAYS * 864e5;
  } catch {
    return false;
  }
}
function rememberLater() {
  try {
    localStorage.setItem(LATER_KEY, String(Date.now()));
  } catch {
    // жеке режим — эсте калбайт
  }
}

// Сайтка киргенде: «Билдирмелерди күйгүзөсүзбү?» (сайтта гана; APK'да push өзүнчө сурайт).
// iPhone'до адегенде сайтты башкы экранга кошуу керек — ошонун кадамдарын көрсөтөт.
export function WebPushPrompt({ delay = 2500 }: { delay?: number }) {
  const { t } = useT();
  const toast = useToast();
  const [st, setSt] = useState<WebPushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const id = setTimeout(() => {
      const s = webPushState();
      if ((s === 'default' || s === 'ios-install') && !askedRecently()) setSt(s);
    }, delay);
    return () => clearTimeout(id);
  }, [delay]);

  if (!st) return null;
  const close = () => {
    rememberLater();
    setSt(null);
  };
  const turnOn = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await enableWebPush();
      if (r === 'granted') {
        toast.show(t('wp.on'));
        setSt(null);
      } else if (r === 'denied') {
        setErr(t('wp.denied'));
        rememberLater();
      } else close();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.head}>
            <View style={styles.bell}>
              <MaterialCommunityIcons name="bell-ring" size={30} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{st === 'ios-install' ? t('wp.iosTitle') : t('wp.title')}</Text>
              <Text style={styles.sub}>{t('wp.sub')}</Text>
            </View>
          </View>
          {st === 'ios-install' ? (
            <View style={{ gap: 10 }}>
              {(['install.ios1', 'install.ios2', 'wp.ios3'] as const).map((k, i) => (
                <View key={k} style={styles.step}>
                  <View style={styles.num}>
                    <Text style={{ color: '#fff', fontWeight: '900' }}>{i + 1}</Text>
                  </View>
                  <Text style={{ flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 }}>{t(k)}</Text>
                </View>
              ))}
              <Button title={t('install.ok')} onPress={close} />
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {!!err && <Text style={{ color: colors.danger, fontWeight: '700' }}>{err}</Text>}
              <Button title={busy ? '…' : t('wp.btn')} icon="bell-ring-outline" disabled={busy} onPress={turnOn} />
              <Pressable onPress={close} hitSlop={8} accessibilityRole="button">
                <Text style={styles.later}>{t('wp.later')}</Text>
              </Pressable>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.45)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 480, backgroundColor: colors.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 28, gap: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  bell: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 19, fontWeight: '900', color: colors.text },
  sub: { fontSize: 14, color: colors.muted, marginTop: 2, lineHeight: 20 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.bg, borderRadius: radius.md, padding: 12 },
  num: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  later: { color: colors.muted, textAlign: 'center', fontWeight: '700', paddingVertical: 6 },
});
