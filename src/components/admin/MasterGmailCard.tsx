import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { Master } from '../../data/content';
import { fetchMasterLogins, MasterLogin, setMasterLogin } from '../../lib/masterLogins';
import { Button, Card, Field } from '../ui';

// Мастердин өз аккаунту: Gmail коюлса, мастер админ панелге Gmail коду менен кирип, QR сканерлеп ремонт жазат
export function MasterGmailCard({ m }: { m: Master }) {
  const { role } = useAdminAuth();
  const [login, setLogin] = useState<MasterLogin | null>(null);
  const [email, setEmail] = useState('');
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const l = (await fetchMasterLogins())[m.id] ?? null;
    setLogin(l);
    setEmail(l?.email ?? '');
  }, [m.id]);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (mail: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await setMasterLogin(m, mail);
      setMsg({
        ok: true,
        text:
          r === 'removed'
            ? 'Мастердин аккаунту алынды — эми админ панелге кире албайт.'
            : r === 'invited'
              ? `Сакталды. ${m.name} админ панелге «Мастерсизби? Gmail коду менен кириңиз» баскычы аркылуу ушул Gmail менен биринчи киргенде аккаунту ачылат.`
              : `Даяр! ${m.name} эми ушул Gmail менен админ панелге кирип, QR сканерлеп ремонт жаза алат.`,
      });
      setEdit(false);
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
    setBusy(false);
  };

  const canEdit = role === 'all';
  return (
    <Card style={[styles.card, { borderColor: login ? colors.success : colors.border }]}>
      <Text style={styles.h}>📱 QR менен ремонт · мастердин өз аккаунту</Text>
      <Text style={styles.muted}>
        Мастер өз Gmail'и менен админ панелге кирет, велосипеддин QR'ин сканерлеп ремонт жазат. Ремонт ушул мастердин атына жазылат, ал өз ремонтторун гана көрөт.
      </Text>
      {login && !edit ? (
        <View style={{ gap: 4 }}>
          <Text style={styles.line}>
            ✉️ <Text style={{ fontWeight: '800' }}>{login.email}</Text>
          </Text>
          <Text style={[styles.line, { color: login.state === 'active' ? colors.success : '#B45309', fontWeight: '700' }]}>
            {login.state === 'active' ? '✅ Аккаунт иштеп турат' : '⏳ Мастер али кире элек — биринчи киргенде ачылат'}
          </Text>
          {!!m.branch && <Text style={styles.line}>📍 {m.branch}</Text>}
        </View>
      ) : (
        canEdit && (edit || !login) && <Field label="Мастердин Gmail'и" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="master@gmail.com" />
      )}
      {!m.branch && <Text style={[styles.line, { color: colors.danger }]}>⚠️ Мастердин точкасы коюлган эмес — адегенде мастерди өзгөртүп, точкасын тандаңыз.</Text>}
      {msg && <Text style={{ color: msg.ok ? colors.success : colors.danger, fontWeight: '600' }}>{msg.text}</Text>}
      {canEdit ? (
        login && !edit ? (
          <View style={styles.row}>
            <Button title="Gmail'ди өзгөртүү" icon="pencil" variant="outline" onPress={() => setEdit(true)} style={{ flex: 1 }} />
            <Button title="Аккаунтту алуу" icon="account-remove" variant="outline" onPress={() => save('')} disabled={busy} style={{ flex: 1 }} />
          </View>
        ) : (
          <Button title={busy ? 'Сакталууда…' : 'Сактоо'} icon="content-save" onPress={() => save(email)} disabled={busy || !email.includes('@') || !m.branch} />
        )
      ) : (
        !login && <Text style={styles.muted}>Башкы админ гана коё алат.</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, borderWidth: 1.5, borderRadius: radius.lg },
  h: { fontWeight: '900', fontSize: 15, color: colors.text },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  line: { color: colors.text, fontSize: 14 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
