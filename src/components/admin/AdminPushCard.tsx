import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { pushStatus, registerPush } from '../../lib/push';
import { supabase } from '../../lib/supabase';
import { enableWebPush, webPushState } from '../../lib/webPush';
import { Button, Card } from '../ui';

// Админдин телефонуна push келиши үчүн: абалын көрсөтөт, бир баскыч менен күйгүзөт жана тест жөнөтөт.
// Push ушул түзмөккө келет — админ кайсы телефондон кирсе, ошол телефондо бир жолу күйгүзүшү керек.

type Info = { web: number; app: number };

const WEB_TEXT: Record<string, string> = {
  granted: 'уруксат бар',
  default: 'күйгүзүлө элек',
  denied: 'браузерде бөгөттөлгөн',
  'ios-install': 'iPhone: адегенде башкы экранга кошуңуз',
  unsupported: 'бул браузер push билбейт',
};

export function AdminPushCard() {
  const [info, setInfo] = useState<Info | null>(null);
  const [state, setState] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    setState(Platform.OS === 'web' ? webPushState() : pushStatus() || '…');
    if (!supabase) return;
    const { data } = await supabase.auth.getUser();
    const uid = data.user?.id;
    if (!uid) return;
    const [w, a] = await Promise.all([
      supabase.from('web_push_subs').select('endpoint', { count: 'exact', head: true }).eq('user_id', uid),
      supabase.from('push_tokens').select('token', { count: 'exact', head: true }).eq('user_id', uid),
    ]);
    setInfo({ web: w.count ?? 0, app: a.count ?? 0 });
  }, []);

  useEffect(() => {
    // Уруксат мурунтан бар болсо — ушул админдин аккаунтуна кайра байлайбыз
    registerPush().finally(load);
  }, [load]);

  if (!supabase) return null;

  const turnOn = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (Platform.OS === 'web') {
        const r = await enableWebPush();
        if (r !== 'granted') setMsg({ ok: false, text: WEB_TEXT[r] ?? r });
        else setMsg({ ok: true, text: 'Күйгүзүлдү ✓ Эми «Тест» басып текшериңиз.' });
      } else {
        const r = await registerPush();
        setMsg({ ok: r.startsWith('ok'), text: r.startsWith('ok') ? 'Күйгүзүлдү ✓ Эми «Тест» басып текшериңиз.' : r });
      }
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
    await load();
    setBusy(false);
  };

  const test = async () => {
    setBusy(true);
    setMsg(null);
    const { data } = await supabase!.auth.getUser();
    const uid = data.user?.id;
    const { error } = uid
      ? await supabase!.from('notifications').insert({ user_id: uid, title: '🔔 Тест билдирме', body: 'Push иштеп жатат! Жаңы буйрутма, өтүнмө келсе ушундай чыгат.', kind: 'admin', link: '/admin' })
      : { error: { message: 'аккаунт табылган жок' } };
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: 'Жөнөтүлдү. 5–10 секунддун ичинде телефонго чыгышы керек.' });
    setBusy(false);
  };

  const total = (info?.web ?? 0) + (info?.app ?? 0);
  const ready = Platform.OS === 'web' ? state === 'granted' && (info?.web ?? 0) > 0 : total > 0;

  return (
    <Card style={{ gap: 10, borderColor: ready ? colors.success : '#F59E0B', borderWidth: 1.5 }}>
      <View style={styles.row}>
        <MaterialCommunityIcons name={ready ? 'bell-check' : 'bell-alert'} size={24} color={ready ? colors.success : '#B45309'} />
        <Text style={styles.title}>{ready ? 'Push билдирмелер күйүк' : 'Push билдирмелер өчүк'}</Text>
      </View>
      <Text style={styles.small}>
        Ушул түзмөк: {Platform.OS === 'web' ? `сайт — ${WEB_TEXT[state] ?? state}` : `колдонмо — ${state}`}
        {info ? `\nАккаунтуңузга байланган: сайт ${info.web}, колдонмо ${info.app}` : ''}
      </Text>
      {state === 'ios-install' && (
        <Text style={styles.small}>
          iPhone'до: Safari'де «Бөлүшүү» (□↑) → «На экран Домой» → башкы экрандагы Jorgo сөлөкөтүнөн ачып, админге кириңиз → «Күйгүзүү».
        </Text>
      )}
      <View style={styles.row}>
        {!ready && <Button title="Күйгүзүү" icon="bell-ring" onPress={turnOn} disabled={busy} style={{ flex: 1 }} />}
        <Button title="Тест" icon="send" variant="outline" onPress={test} disabled={busy} style={{ flex: 1 }} />
      </View>
      {msg && <Text style={[styles.small, { color: msg.ok ? colors.success : colors.danger, fontWeight: '600' }]}>{msg.text}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, fontWeight: '800', color: colors.text, flex: 1 },
  small: { fontSize: 13, color: colors.muted, lineHeight: 18, borderRadius: radius.sm },
});
