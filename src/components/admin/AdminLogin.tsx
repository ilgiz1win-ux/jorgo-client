import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { isRemote } from '../../config/backend';
import { SHOP } from '../../config/shop';
import { adminColors, colors } from '../../config/theme';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { BikeTowIn, bikeSpace } from '../BikeRide';
import { Button, Card, Field } from '../ui';

export function AdminLogin() {
  const { login, sendCode, verifyCode } = useAdminAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Мастерлер өз Gmail'и менен кирет: почтага код барат
  const [byCode, setByCode] = useState(false);
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);

  const send = async () => {
    setBusy(true);
    const e = await sendCode(email);
    setError(e);
    if (!e) setSent(true);
    setBusy(false);
  };
  const verify = async () => {
    setBusy(true);
    setError(await verifyCode(email, code));
    setBusy(false);
  };
  const switchMode = () => {
    setByCode(!byCode);
    setError(null);
    setSent(false);
    setCode('');
  };

  const submit = async () => {
    setBusy(true);
    setError(await login(email, password));
    setBusy(false);
  };

  return (
    <KeyboardAvoidingView style={styles.wrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.head}>
        <MaterialCommunityIcons name="shield-account" size={56} color="#fff" />
        <Text style={styles.title}>{SHOP.name} Админ</Text>
        <Text style={styles.sub}>Товарларды, бааларды жана акцияларды башкаруу</Text>
      </View>
      <BikeTowIn bikeWidth={110}>
      <Card style={{ gap: 14 }}>
        <View style={{ height: bikeSpace(110) }} />
        {byCode ? (
          <>
            <Text style={styles.mHead}>👨‍🔧 Мастер · Gmail коду менен кирүү</Text>
            <Field
              label="Сиздин Gmail"
              value={email}
              onChangeText={(v) => {
                setEmail(v);
                if (sent) setSent(false);
              }}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="master@gmail.com"
            />
            {sent && (
              <>
                <Text style={styles.note}>📩 {email.trim()} дарегине код жөнөтүлдү. Почтаңызды ачып («Спам» папкасын да карап), кодду жазыңыз.</Text>
                <Field label="Код" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" placeholder="12345678" onSubmitEditing={verify} />
              </>
            )}
            {error && <Text style={{ color: colors.danger, fontWeight: '600' }}>{error}</Text>}
            {sent ? (
              <Button title={busy ? 'Текшерилүүдө…' : 'Кирүү'} icon="login" onPress={verify} disabled={busy || code.length < 6} />
            ) : (
              <Button title={busy ? 'Жөнөтүлүүдө…' : 'Gmail\'ге код жөнөтүү'} icon="email-fast" onPress={send} disabled={busy || !email.includes('@')} />
            )}
            {sent && (
              <Pressable onPress={send} disabled={busy} hitSlop={6}>
                <Text style={styles.link}>Кодду кайра жөнөтүү</Text>
              </Pressable>
            )}
          </>
        ) : (
          <>
        {isRemote && (
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="admin@mail.com" />
        )}
        <Field
          label={isRemote ? 'Сырсөз' : 'PIN-код'}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          keyboardType={isRemote ? 'default' : 'number-pad'}
          placeholder={isRemote ? '••••••••' : '••••'}
          onSubmitEditing={submit}
        />
        {error && <Text style={{ color: colors.danger, fontWeight: '600' }}>{error}</Text>}
        <Button title={busy ? 'Кирүүдө…' : 'Кирүү'} icon="login" onPress={submit} disabled={busy || !password} />
          </>
        )}
        <Pressable onPress={switchMode} hitSlop={6} accessibilityRole="button">
          <Text style={styles.link}>{byCode ? '← Админ: email жана сырсөз менен кирүү' : '👨‍🔧 Мастерсизби? Gmail коду менен кириңиз'}</Text>
        </Pressable>
        {!isRemote && (
          <Text style={styles.note}>
            Демо режим: сервер туташа элек, өзгөртүүлөр ушул түзмөктө гана сакталат. Демо PIN: 1234
          </Text>
        )}
      </Card>
      </BikeTowIn>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', padding: 20, gap: 20, backgroundColor: adminColors.header, overflow: 'hidden' },
  head: { alignItems: 'center', gap: 6 },
  title: { color: '#fff', fontSize: 26, fontWeight: '900' },
  sub: { color: '#CBD5E1', textAlign: 'center' },
  note: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  link: { color: colors.primary, fontWeight: '800', textAlign: 'center', fontSize: 14 },
  mHead: { fontWeight: '900', fontSize: 16, color: colors.text, textAlign: 'center' },
});
