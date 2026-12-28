import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { pickAndUploadImage } from '../../lib/pickImage';
import { MasterPay } from '../../lib/masterWork';
import { Button, Field } from '../ui';

// Мастердин төлөм реквизити: банк, эсеп/телефон, QR сүрөтү. Админ ушул QR'ге которот.
export function MasterPayView({ pay }: { pay: MasterPay }) {
  if (!pay.bank && !pay.account && !pay.qrUrl) return <Text style={styles.muted}>💳 Акча кайда которулары коюла элек</Text>;
  return (
    <View style={styles.view}>
      <Text style={styles.label}>💳 Акча ушул жерге которулат</Text>
      {(!!pay.bank || !!pay.account) && (
        <Text selectable style={styles.line}>
          {pay.bank}
          {pay.bank && pay.account ? ' · ' : ''}
          <Text style={{ fontWeight: '900' }}>{pay.account}</Text>
        </Text>
      )}
      {!!pay.qrUrl && <Image source={{ uri: pay.qrUrl }} style={styles.qr} resizeMode="contain" accessibilityLabel="Төлөм QR" />}
    </View>
  );
}

export function MasterPayEdit({ pay, onSave, withPercent }: { pay: MasterPay; onSave: (p: MasterPay) => Promise<void>; withPercent?: boolean }) {
  const [bank, setBank] = useState(pay.bank);
  const [account, setAccount] = useState(pay.account);
  const [qr, setQr] = useState(pay.qrUrl);
  const [pct, setPct] = useState(String(pay.percent));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const upload = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const url = await pickAndUploadImage([1, 1]);
      if (url) setQr(url);
    } catch (e) {
      setMsg({ ok: false, text: 'QR жүктөлгөн жок: ' + (e instanceof Error ? e.message : '') });
    }
    setBusy(false);
  };
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await onSave({ ...pay, bank: bank.trim(), account: account.trim(), qrUrl: qr, percent: withPercent ? Math.min(100, Math.max(0, parseInt(pct.replace(/\D/g, ''), 10) || 0)) : pay.percent });
      setMsg({ ok: true, text: 'Сакталды ✅' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
    setBusy(false);
  };
  return (
    <View style={{ gap: 8 }}>
      {withPercent && <Field label="Мастердин пайызы (кызматтан), %" value={pct} onChangeText={(v) => setPct(v.replace(/\D/g, '').slice(0, 3))} keyboardType="number-pad" placeholder="50" />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Банк" value={bank} onChangeText={setBank} placeholder="MBank" />
        </View>
        <View style={{ flex: 1.3 }}>
          <Field label="Эсеп же телефон" value={account} onChangeText={setAccount} placeholder="0700 123 456" />
        </View>
      </View>
      <Pressable onPress={upload} style={styles.qrBtn} disabled={busy} accessibilityRole="button">
        {qr ? <Image source={{ uri: qr }} style={styles.qrSmall} resizeMode="contain" /> : <MaterialCommunityIcons name="qrcode-plus" size={30} color={colors.primary} />}
        <Text style={{ color: colors.primary, fontWeight: '800', flex: 1 }}>{qr ? 'QR сүрөтүн алмаштыруу' : 'Банктын QR сүрөтүн жүктөө'}</Text>
        {busy && <ActivityIndicator color={colors.primary} />}
      </Pressable>
      {msg && <Text style={{ color: msg.ok ? colors.success : colors.danger, fontWeight: '600' }}>{msg.text}</Text>}
      <Button title="Сактоо" icon="content-save" onPress={save} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  view: { gap: 6, backgroundColor: colors.bg, borderRadius: radius.md, padding: 10, borderWidth: 1, borderColor: colors.border },
  label: { fontSize: 12, fontWeight: '800', color: colors.muted },
  line: { color: colors.text, fontSize: 15 },
  muted: { color: colors.muted, fontSize: 13 },
  qr: { width: 200, height: 200, alignSelf: 'center', borderRadius: radius.md, backgroundColor: '#fff' },
  qrBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary, borderRadius: radius.md, padding: 10 },
  qrSmall: { width: 56, height: 56, backgroundColor: '#fff', borderRadius: 6 },
});
