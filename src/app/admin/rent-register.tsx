import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DocImage } from '../../components/account/DocImage';
import { RelativesForm } from '../../components/account/RelativesForm';
import { Button, Card, Field } from '../../components/ui';
import { isRemote } from '../../config/backend';
import { colors, radius } from '../../config/theme';
import { DocKind, docPathKey, formatPhone, normalizePhone, pickAndUploadDoc, Profile, relativesReady } from '../../lib/account';
import { createRenterAccount, isGmailLike, lookupRenter, Renter, saveRenter } from '../../lib/rentRegister';

// Ижарага каттоо: кардар Gmail'ин айтат → админ паспортун, селфисин, туугандарын ушул жерден каттайт.
// Кардар ошол Gmail менен колдонмого кирсе — ижарага ала берет.

const DOCS: { kind: DocKind; label: string; required: boolean }[] = [
  { kind: 'selfie', label: 'Селфи (жүзү)', required: true },
  { kind: 'passport', label: 'Паспорт (сүрөтү бар бети)', required: true },
  { kind: 'license', label: 'Айдоочулук күбөлүк (милдеттүү эмес)', required: false },
];

const errText = (e: unknown) => {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (/admin_rent_lookup|admin_rent_register|schema cache/i.test(m)) return 'SQL иштетиле элек (044_admin_roles.sql).';
  if (/rent admin only/i.test(m)) return 'Бул ижара админине же башкы админге гана.';
  if (/rate limit|seconds/i.test(m)) return 'Кат жөнөтүү чеги толду. Бир мүнөттөн кийин кайра басыңыз.';
  return m || 'Ката кетти';
};

export default function RentRegister() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [renter, setRenter] = useState<Renter | null>(null);
  const [p, setP] = useState<Profile | null>(null);
  const [notFound, setNotFound] = useState(false);

  const find = async () => {
    setBusy(true);
    setMsg(null);
    setNotFound(false);
    setRenter(null);
    try {
      const r = await lookupRenter(email);
      if (r) {
        setRenter(r);
        setP(r.profile);
      } else setNotFound(true);
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    }
    setBusy(false);
  };

  // Аккаунт жок: Gmail'ге код жөнөтүп, аккаунт түзөбүз да кайра издейбиз
  // Билдирмеден келсе (кардар «Админге кабар берүү» басканда) — Gmail дароо изделет
  useEffect(() => {
    if (isRemote && isGmailLike(email)) find();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const create = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await createRenterAccount(email);
      await new Promise((r) => setTimeout(r, 1200));
      const r = await lookupRenter(email);
      if (!r) throw new Error('Аккаунт түзүлгөн жок. Кардар колдонмого ушул Gmail менен бир жолу кирсин, анан кайра издеңиз.');
      setNotFound(false);
      setRenter(r);
      setP(r.profile);
      setMsg({ ok: true, text: `Аккаунт түзүлдү. ${r.email} дарегине кирүү коду жөнөтүлдү.` });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    }
    setBusy(false);
  };

  const upload = async (kind: DocKind, source: 'camera' | 'library') => {
    if (!renter || !p) return;
    setMsg(null);
    try {
      const path = await pickAndUploadDoc(renter.userId, kind, source);
      if (path) setP((cur) => (cur ? { ...cur, [docPathKey(kind)]: path } : cur));
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error && e.message === 'camera' ? 'Камерага уруксат жок' : errText(e) });
    }
  };

  const phoneOk = !!p && !!normalizePhone(p.phone);
  const valid =
    !!p && p.fullName.trim().length > 1 && phoneOk && p.passportNo.trim().length >= 5 && (p.passportIssuedBy ?? '').trim().length >= 3 &&
    p.address.trim().length >= 3 && !!p.selfiePath && !!p.passportPath && relativesReady(p.relatives);

  const save = async () => {
    if (!renter || !p) return;
    setBusy(true);
    setMsg(null);
    try {
      const ph = normalizePhone(p.phone);
      await saveRenter(renter.userId, { ...p, phone: ph ? formatPhone(ph) : p.phone });
      setMsg({ ok: true, text: `✅ ${p.fullName} ижарага катталды. Кардар ${renter.email} менен кирип, велосипед ала берет.` });
      setRenter({ ...renter, registered: true });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    }
    setBusy(false);
  };

  const reset = () => {
    setEmail('');
    setRenter(null);
    setP(null);
    setNotFound(false);
    setMsg(null);
  };

  if (!isRemote) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={styles.hint}>Демо режимде ижарага каттоо иштебейт — сервер туташканда гана.</Text>
      </View>
    );
  }

  const set = (k: keyof Profile, v: string) => setP((cur) => (cur ? { ...cur, [k]: v } : cur));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Text style={styles.hint}>
          Кардардан Gmail'ин гана сураңыз. Паспортун, селфисин жана туугандарын ушул жерден сиз каттайсыз. Кардар ошол Gmail менен колдонмого кирсе, ижарага ала берет.
        </Text>

        <Card style={{ gap: 10 }}>
          <Text style={styles.h}>1. Кардардын Gmail'и</Text>
          <Field label="Gmail" value={email} onChangeText={setEmail} placeholder="example@gmail.com" autoCapitalize="none" keyboardType="email-address" editable={!renter} />
          {!renter ? (
            <Button title="Издөө" icon="magnify" onPress={find} disabled={busy || !isGmailLike(email)} />
          ) : (
            <View style={styles.found}>
              <MaterialCommunityIcons name={renter.registered ? 'shield-check' : 'account-check'} size={22} color={colors.primary} />
              <Text style={{ flex: 1, color: colors.text, fontWeight: '700' }}>
                {renter.email}
                {renter.registered ? ' · мурун катталган (өзгөртсөңүз болот)' : ' · аккаунт табылды'}
              </Text>
              <Pressable onPress={reset} hitSlop={8}>
                <Text style={{ color: colors.primary, fontWeight: '800' }}>Башка</Text>
              </Pressable>
            </View>
          )}
          {notFound && (
            <View style={{ gap: 8 }}>
              <Text style={styles.hint}>Бул Gmail менен аккаунт жок. Түзүп коюңуз: кардардын Gmail'ине кирүү коду барат.</Text>
              <Button title="Аккаунт түзүү" icon="account-plus" onPress={create} disabled={busy} />
            </View>
          )}
        </Card>

        {renter && p && (
          <>
            <Card style={{ gap: 12 }}>
              <Text style={styles.h}>2. Паспорт маалыматы</Text>
              <Field label="Аты-жөнү *" value={p.fullName} onChangeText={(v) => set('fullName', v)} placeholder="Асанов Нурлан" />
              <Field label="Телефону *" value={p.phone} onChangeText={(v) => set('phone', v)} placeholder="+996 700 123 456" keyboardType="phone-pad" />
              <Field label="Туулган күнү" value={p.birthDate} onChangeText={(v) => set('birthDate', v)} placeholder="01.01.1995" />
              <Field label="Паспорт номери *" value={p.passportNo} onChangeText={(v) => set('passportNo', v)} placeholder="ID1234567" autoCapitalize="characters" />
              <Field label="Паспорт ким берген (Выдан) *" value={p.passportIssuedBy ?? ''} onChangeText={(v) => set('passportIssuedBy', v)} placeholder="МКК 216041" autoCapitalize="characters" />
              <Field label="Жашаган дареги *" value={p.address} onChangeText={(v) => set('address', v)} placeholder="Бишкек, көчө, үй" />
              <Field label="Экинчи телефон" value={p.phone2 ?? ''} onChangeText={(v) => set('phone2', v)} placeholder="+996 555 123 456" keyboardType="phone-pad" />
            </Card>

            <Card style={{ gap: 12 }}>
              <Text style={styles.h}>3. Сүрөттөр</Text>
              {DOCS.map((d) => {
                const path = p[docPathKey(d.kind)];
                return (
                  <View key={d.kind} style={styles.doc}>
                    <View style={styles.thumb}>
                      {path ? <DocImage path={path} style={StyleSheet.absoluteFill} /> : <MaterialCommunityIcons name="image-plus" size={26} color={colors.muted} />}
                    </View>
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text style={{ fontWeight: '700', color: colors.text }}>
                        {d.label}
                        {d.required && !path ? ' *' : path ? '  ✓' : ''}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        {Platform.OS !== 'web' && (
                          <Pressable style={styles.small} onPress={() => upload(d.kind, 'camera')}>
                            <MaterialCommunityIcons name="camera" size={16} color={colors.primary} />
                            <Text style={styles.smallText}>Камера</Text>
                          </Pressable>
                        )}
                        <Pressable style={styles.small} onPress={() => upload(d.kind, 'library')}>
                          <MaterialCommunityIcons name="image" size={16} color={colors.primary} />
                          <Text style={styles.smallText}>{Platform.OS === 'web' ? 'Сүрөт тандоо' : 'Галерея'}</Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                );
              })}
            </Card>

            <Card style={{ gap: 12 }}>
              <Text style={styles.h}>4. Туугандары</Text>
              <RelativesForm value={p.relatives} onChange={(v) => setP((cur) => (cur ? { ...cur, relatives: v } : cur))} />
            </Card>

            {busy ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <Button title={renter.registered ? 'Өзгөртүүнү сактоо' : 'Ижарага каттоо'} icon="shield-check" onPress={save} disabled={!valid} />
            )}
            {!valid && <Text style={[styles.hint, { textAlign: 'center' }]}>* белгиленгендерди, эки сүрөттү жана туугандарды толтуруңуз</Text>}
          </>
        )}

        {msg && <Text style={{ color: msg.ok ? colors.success : colors.danger, fontWeight: '600' }}>{msg.text}</Text>}
        {renter?.registered && msg?.ok && <Button title="Кийинки кардар" icon="account-plus" variant="outline" onPress={reset} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 12, paddingBottom: 60, width: '100%', maxWidth: 760, alignSelf: 'center' },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  h: { fontSize: 16, fontWeight: '800', color: colors.text },
  found: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 10 },
  doc: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  small: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.primary, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  smallText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
});
