import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { useT } from '../../i18n';
import { BANKS, bankLabel, checkPartnerBank, getPartnerBank, PartnerBank, savePartnerBank } from '../../lib/partnerEarnings';
import { Button, Card } from '../ui';

// Партнердун банк реквизити: Jorgo акчаны ушул банкка которот.
// Партнер өзү жана админ гана көрөт / өзгөртөт.
export function PartnerBankCard({ ownerId, admin = false, onLoaded }: { ownerId: string; admin?: boolean; onLoaded?: (b: PartnerBank | null) => void }) {
  const { t } = useT();
  const [b, setB] = useState<PartnerBank | null | undefined>(undefined);
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState<PartnerBank>({ bank: 'mbank', bankName: '', account: '', holder: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    getPartnerBank(ownerId)
      .then((x) => {
        setB(x);
        onLoaded?.(x);
      })
      .catch(() => setB(null));
  }, [ownerId, onLoaded]);
  useEffect(load, [load]);

  const start = () => {
    setF(b ?? { bank: 'mbank', bankName: '', account: '', holder: '' });
    setMsg(null);
    setEdit(true);
  };
  const save = async () => {
    const e = checkPartnerBank(f);
    if (e) return setMsg(t(e === 'account' ? 'pb.errAccount' : e === 'holder' ? 'pb.errHolder' : 'pb.errBankName'));
    setBusy(true);
    setMsg(null);
    try {
      await savePartnerBank(ownerId, f);
      setEdit(false);
      setMsg(t('pb.saved'));
      load();
    } catch (er) {
      setMsg(er instanceof Error ? er.message : t('pb.error'));
    }
    setBusy(false);
  };

  if (b === undefined) return <ActivityIndicator color={colors.primary} />;
  const cash = f.bank === 'cash';

  return (
    <Card style={[{ gap: 10 }, !b && !edit && { borderWidth: 1.5, borderColor: '#F59E0B', backgroundColor: '#FFFBEB' }]}>
      <Text style={styles.h}>🏦 {admin ? t('pb.titleAdmin') : t('pb.title')}</Text>
      {!admin && <Text style={styles.muted}>{b?.payMode === 'direct' ? 'Ижарачылар ижара акысын ушул реквизитке сизге түз төлөп, скриншотун жөнөтүшөт.' : t('pb.flow')}</Text>}
      {!edit && b && (
        <View style={styles.cur}>
          <Text style={styles.bank}>{bankLabel(b)}</Text>
          {b.bank !== 'cash' && (
            <>
              <Text selectable style={styles.acc}>{b.account}</Text>
              <Text style={styles.muted}>{t('pb.holder')}: {b.holder}</Text>
            </>
          )}
          {b.bank === 'cash' && <Text style={styles.muted}>{t('pb.cashHint')}</Text>}
        </View>
      )}
      {!edit && !b && <Text style={{ color: '#92400E', fontWeight: '700', lineHeight: 19 }}>{admin ? t('pb.noneAdmin') : t('pb.none')}</Text>}
      {!edit && <Button title={b ? t('pb.change') : t('pb.add')} icon="bank" variant={b ? 'outline' : 'primary'} onPress={start} />}

      {edit && (
        <View style={{ gap: 10 }}>
          <Text style={styles.label}>{t('pb.choose')}</Text>
          <View style={styles.chips}>
            {BANKS.map((x) => {
              const on = f.bank === x.key;
              return (
                <Pressable key={x.key} onPress={() => setF({ ...f, bank: x.key })} style={[styles.chip, on && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                  <Text style={[styles.chipT, on && { color: '#fff' }]}>{x.key === 'other' ? t('pb.other') : x.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {f.bank === 'other' && <TextInput value={f.bankName} onChangeText={(v) => setF({ ...f, bankName: v })} placeholder={t('pb.bankName')} placeholderTextColor={colors.muted} style={styles.input} maxLength={60} />}
          {!cash && (
            <>
              <Text style={styles.label}>{t('pb.account')}</Text>
              <TextInput value={f.account} onChangeText={(v) => setF({ ...f, account: v.replace(/[^\d+\s-]/g, '') })} placeholder={t('pb.accountPh')} placeholderTextColor={colors.muted} keyboardType="phone-pad" style={styles.input} maxLength={40} />
              <Text style={styles.label}>{t('pb.holder')}</Text>
              <TextInput value={f.holder} onChangeText={(v) => setF({ ...f, holder: v })} placeholder={t('pb.holderPh')} placeholderTextColor={colors.muted} style={styles.input} maxLength={80} />
            </>
          )}
          <Text style={styles.muted}>🔒 {t('pb.private')}</Text>
          {busy ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button title={t('pb.cancel')} variant="outline" onPress={() => setEdit(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title={t('pb.save')} icon="check" onPress={save} />
              </View>
            </View>
          )}
        </View>
      )}
      {!!msg && <Text style={{ color: msg === t('pb.saved') ? colors.success : colors.danger, fontWeight: '700' }}>{msg}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 16, fontWeight: '900', color: colors.text },
  muted: { color: colors.muted, fontSize: 12.5, lineHeight: 18 },
  label: { color: colors.text, fontWeight: '800', fontSize: 13 },
  cur: { backgroundColor: colors.bg, borderRadius: radius.md, padding: 12, gap: 3 },
  bank: { fontSize: 17, fontWeight: '900', color: colors.primary },
  acc: { fontSize: 18, fontWeight: '800', color: colors.text, letterSpacing: 0.5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1.5, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#fff' },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipT: { fontWeight: '800', color: colors.text, fontSize: 13 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text, backgroundColor: '#fff' },
});
