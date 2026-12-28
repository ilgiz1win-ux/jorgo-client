import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../config/theme';
import { useT } from '../../i18n';
import { supabase } from '../../lib/supabase';
import { Button } from '../ui';

// Ижарага катталуу: кардардан Gmail гана. Паспорт, селфи, туугандарды админ панелден админ каттайт.
export function RentAskAdmin() {
  const { t } = useT();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle');

  useEffect(() => {
    supabase?.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ''));
  }, []);

  const send = async () => {
    if (!supabase) return setState('sent');
    setState('busy');
    const { error } = await supabase.rpc('request_rent_registration');
    setState(error ? 'error' : 'sent');
  };

  const shown = email.endsWith('.jorgo.app') ? '' : email;

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.card}>
        <MaterialCommunityIcons name="account-tie" size={48} color={colors.primary} />
        <Text style={styles.title}>{t('rr.ask.title')}</Text>
        <Text style={styles.text}>{t('rr.ask.text')}</Text>
        {!!shown && (
          <View style={styles.mail}>
            <Text style={styles.label}>{t('rr.ask.gmail')}</Text>
            <Text style={styles.email} selectable>
              {shown}
            </Text>
          </View>
        )}
      </View>
      {state === 'sent' ? (
        <Text style={styles.sent}>{t('rr.ask.sent')}</Text>
      ) : (
        <Button title={t('rr.ask.send')} icon="send" onPress={send} disabled={state === 'busy'} />
      )}
      {state === 'error' && <Text style={styles.err}>{t('acc.doc.error')}</Text>}
      <Text style={styles.text}>{t('rr.need')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 14, paddingBottom: 40, width: '100%', maxWidth: 640, alignSelf: 'center' },
  card: { alignItems: 'center', gap: 10, borderRadius: 24, padding: 22, backgroundColor: colors.primarySoft },
  title: { fontSize: 20, fontWeight: '900', color: colors.text, textAlign: 'center' },
  text: { fontSize: 14, color: colors.muted, textAlign: 'center', lineHeight: 20 },
  mail: { alignItems: 'center', gap: 2, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 10, alignSelf: 'stretch' },
  label: { fontSize: 12, color: colors.muted },
  email: { fontSize: 17, fontWeight: '800', color: colors.text },
  sent: { fontSize: 15, fontWeight: '700', color: colors.primary, textAlign: 'center' },
  err: { color: colors.danger, textAlign: 'center' },
});
