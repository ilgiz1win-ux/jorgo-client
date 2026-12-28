import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Button, Card, Chip, Field } from '../../components/ui';
import { colors, radius } from '../../config/theme';
import { useContent } from '../../context/ContentContext';
import type { Master } from '../../data/content';
import { newId } from '../../lib/catalogApi';
import { pickAndUploadImage } from '../../lib/pickImage';
import { createMasterAccount, fetchHires, fetchMasterLinks, genPassword, MasterHire, trialDaysLeft, unlinkMaster } from '../../lib/repairs';
import { EMAIL_RE, fetchMasterLogins, MasterLogin, setMasterLogin } from '../../lib/masterLogins';
import { fetchMasterPays, MasterPay, payOf, saveMasterPay } from '../../lib/masterWork';

const empty = (): Master => ({
  id: '',
  name: '',
  specialty: '',
  experience: '',
  branch: '',
  active: true,
  rating: 5,
  orders: 0,
  hoursFrom: '09:00',
  hoursTo: '18:00',
  outcall: false,
  outcallNote: '',
});

// "9" → "09:00", "930" → "09:30"
const fixTime = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 4);
  if (!d) return '';
  const h = d.length <= 2 ? d : d.slice(0, d.length - 2);
  const m = d.length <= 2 ? '00' : d.slice(-2);
  return `${h.padStart(2, '0')}:${m}`;
};

// Оңдоо мастерлери: сүрөтү, аты, адистиги, тажрыйбасы, филиалы
export default function AdminMasters() {
  const { masters, saveMaster, deleteMaster, branches } = useContent();
  const [draft, setDraftRaw] = useState<Master | null>(null);
  const [ratingText, setRatingText] = useState('5');
  const [ordersText, setOrdersText] = useState('0');
  const setDraft = (m: Master | null) => {
    // Сан талааларын жаңы мастер ачылганда гана толтурабыз (терип жатканда өчүрбөйт)
    const opening = m && (!draft || m.id !== draft.id);
    setDraftRaw(m);
    if (m && opening) {
      setRatingText(String(m.rating));
      setOrdersText(String(m.orders));
      setGmail(m.id ? (logins[m.id]?.email ?? '') : '');
      setPctText(String(m.id ? payOf(pays, m.id).percent : 50));
    }
  };
  const [uploading, setUploading] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Мастердин аккаунту (мастер панелине кирүү үчүн)
  const [links, setLinks] = useState<Record<string, boolean>>({});
  const [linkLogin, setLinkLogin] = useState('');
  const [linkPass, setLinkPass] = useState(genPassword());
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkMsg, setLinkMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [hires, setHires] = useState<Record<string, MasterHire>>({});
  // Мастер Gmail менен кирет (046) жана өз пайызы менен иштейт (047)
  const [logins, setLogins] = useState<Record<string, MasterLogin>>({});
  const [pays, setPays] = useState<Record<string, MasterPay>>({});
  const [gmail, setGmail] = useState('');
  const [pctText, setPctText] = useState('50');
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const reloadLinks = () => {
    fetchMasterLinks().then(setLinks).catch(() => {});
    fetchHires().then(setHires).catch(() => {});
    fetchMasterLogins().then(setLogins).catch(() => {});
    fetchMasterPays().then(setPays).catch(() => {});
  };
  useEffect(reloadLinks, []);
  // Мастердин аккаунтун админ гана түзөт: телефон + сырсөз
  const doCreate = async (m: Master) => {
    setLinkMsg(null);
    setLinkBusy(true);
    try {
      const phone9 = linkLogin.replace(/\D/g, '').slice(-9);
      const r = await createMasterAccount(m.id, phone9, linkPass, m.name);
      if (!r.ok) throw new Error('Аккаунт табылган жок.');
      setLinkLogin('');
      setLinkPass(genPassword());
      setLinkMsg({ ok: true, text: r.existed ? 'Бул номерге мастер аккаунту мурда түзүлгөн экен — ошол аккаунт байланды, сырсөзү мурдагыдай.' : 'Аккаунт түзүлдү. Логин менен сырсөздү мастерге бериңиз.' });
      reloadLinks();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setLinkMsg({ ok: false, text: msg.includes('admin_create_master_account') ? 'SQL иштетиле элек (019).' : msg || 'Ката кетти' });
    }
    setLinkBusy(false);
  };
  const doUnlink = async (id: string) => {
    setLinkMsg(null);
    try {
      await unlinkMaster(id);
      setLinkMsg({ ok: true, text: 'Аккаунт ажыратылды — мастер панелге кире албайт.' });
      reloadLinks();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setLinkMsg({ ok: false, text: msg.includes('admin_unlink_master') ? 'SQL иштетиле элек (019).' : msg || 'Ката кетти' });
    }
  };

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      const m = e instanceof Error ? e.message : 'Ката кетти';
      setError(m.includes('masters') ? 'SQL иштетиле элек (011_masters.sql).' : m);
      return false;
    }
  };

  const pick = async () => {
    setUploading(true);
    setError(null);
    try {
      const url = await pickAndUploadImage([1, 1]);
      if (url) setDraftRaw((d) => (d ? { ...d, photoUrl: url } : d));
    } catch (e) {
      setError('Сүрөт жүктөлгөн жок: ' + (e instanceof Error ? e.message : ''));
    }
    setUploading(false);
  };

  const save = async () => {
    if (!draft) return;
    const m: Master = {
      ...draft,
      id: draft.id || newId('master'),
      name: draft.name.trim(),
      specialty: draft.specialty.trim(),
      experience: draft.experience.trim(),
      branch: draft.branch.trim(),
      rating: Math.min(5, Math.max(0, Number(ratingText.replace(',', '.')) || 0)),
      orders: Math.max(0, parseInt(ordersText.replace(/\D/g, ''), 10) || 0),
      hoursFrom: fixTime(draft.hoursFrom),
      hoursTo: fixTime(draft.hoursTo),
      outcallNote: draft.outcall ? draft.outcallNote.trim() : '',
    };
    const mail = gmail.trim().toLowerCase();
    if (mail && !EMAIL_RE.test(mail)) return setError('Gmail дареги туура эмес');
    if (mail && !m.branch) return setError('Gmail менен кирүү үчүн мастердин точкасын (филиалын) тандаңыз');
    const ok = await run(async () => {
      await saveMaster(m);
      const pct = Math.min(100, Math.max(0, parseInt(pctText.replace(/\D/g, ''), 10) || 0));
      if (pct !== payOf(pays, m.id).percent || !pays[m.id]) await saveMasterPay({ ...payOf(pays, m.id), percent: pct });
      if (mail !== (logins[m.id]?.email ?? '')) {
        const r = await setMasterLogin(m, mail);
        setSaveMsg(
          r === 'removed'
            ? `${m.name}: Gmail алынды.`
            : `${m.name} сакталды. Мастер админ панелге «Мастерсизби? Gmail коду менен кириңиз» баскычы менен ${mail} аркылуу кирет — почтасына код келет.`,
        );
      } else setSaveMsg(`${m.name} сакталды.`);
    });
    reloadLinks();
    if (ok) setDraft(null);
  };

  const editor = draft && (
    <Card style={{ gap: 12 }}>
      <Text style={styles.h}>{draft.id ? 'Мастерди өзгөртүү' : 'Жаңы мастер'}</Text>
      <Pressable onPress={pick} style={styles.photo} disabled={uploading}>
        {draft.photoUrl ? (
          <Image source={{ uri: draft.photoUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <MaterialCommunityIcons name="account-hard-hat" size={64} color={colors.primary} />
        )}
        <View style={styles.photoBtn}>
          {uploading ? <ActivityIndicator color="#fff" /> : <MaterialCommunityIcons name="camera-plus" size={18} color="#fff" />}
          <Text style={{ color: '#fff', fontWeight: '700' }}>{draft.photoUrl ? 'Сүрөттү алмаштыруу' : 'Сүрөт кошуу'}</Text>
        </View>
      </Pressable>
      <Field label="Аты-жөнү *" value={draft.name} onChangeText={(t) => setDraft({ ...draft, name: t })} placeholder="Мисалы: Азамат" />
      <View style={styles.gmailBox}>
        <Field label="✉️ Мастердин Gmail'и (кирүү үчүн)" value={gmail} onChangeText={setGmail} autoCapitalize="none" keyboardType="email-address" placeholder="master@gmail.com" />
        <Text style={{ color: colors.muted, fontSize: 12 }}>Мастерден Gmail гана керек: ал админ панелге ушул Gmail менен кирет, почтасына код келет. Сырсөз жок. Кирип, QR сканерлеп ремонт жазат, «Жумушка чыктым» басат.</Text>
        {!!draft.id && logins[draft.id] && (
          <Text style={{ color: logins[draft.id].state === 'active' ? colors.success : '#B45309', fontSize: 12, fontWeight: '700' }}>
            {logins[draft.id].state === 'active' ? '✅ Мастер кирген, аккаунту иштеп турат' : '⏳ Мастер али кире элек'}
          </Text>
        )}
        <Field label="Пайызы (кызматтан мастерге), %" value={pctText} onChangeText={(v) => setPctText(v.replace(/\D/g, '').slice(0, 3))} keyboardType="number-pad" placeholder="50" />
      </View>
      <Field label="Адистиги" value={draft.specialty} onChangeText={(t) => setDraft({ ...draft, specialty: t })} placeholder="Мисалы: Мотор жана контроллер" />
      <Field label="Тажрыйбасы" value={draft.experience} onChangeText={(t) => setDraft({ ...draft, experience: t })} placeholder="Мисалы: 5 жыл" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Field label="Рейтинг (0–5)" value={ratingText} onChangeText={setRatingText} keyboardType="decimal-pad" placeholder="4.9" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Аткарган заказдары" value={ordersText} onChangeText={setOrdersText} keyboardType="number-pad" placeholder="120" />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Field label="Иштейт: саат канчадан" value={draft.hoursFrom} onChangeText={(t) => setDraft({ ...draft, hoursFrom: t })} placeholder="09:00" keyboardType="numbers-and-punctuation" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="саат канчага чейин" value={draft.hoursTo} onChangeText={(t) => setDraft({ ...draft, hoursTo: t })} placeholder="18:00" keyboardType="numbers-and-punctuation" />
        </View>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={styles.label}>Кайсы жерде иштейт (филиал)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {branches.map(({ name: b }) => (
            <Chip key={b} label={b} active={draft.branch === b} onPress={() => setDraft({ ...draft, branch: draft.branch === b ? '' : b })} />
          ))}
        </View>
      </View>
      <View style={styles.outcall}>
        <View style={styles.row}>
          <MaterialCommunityIcons name="car-side" size={22} color={colors.primary} />
          <Text style={{ flex: 1, color: colors.text, fontWeight: '700', marginLeft: 8 }}>Жумуштан кийин выездге чыгат</Text>
          <Switch value={draft.outcall} onValueChange={(v) => setDraft({ ...draft, outcall: v })} trackColor={{ true: colors.primary, false: colors.border }} />
        </View>
        {draft.outcall && (
          <Field label="Выезд: убактысы жана баасы" value={draft.outcallNote} onChangeText={(t) => setDraft({ ...draft, outcallNote: t })} placeholder="Мисалы: 18:00–22:00, 500 сомдон" />
        )}
      </View>
      {!!draft.id && links[draft.id] && (
        <View style={styles.linkBox}>
          <View style={styles.row}>
            <MaterialCommunityIcons name="account-key" size={20} color={colors.primary} />
            <Text style={{ flex: 1, color: colors.text, fontWeight: '700', marginLeft: 8 }}>
              Мастер панелине аккаунт: {links[draft.id] ? '✅ бар' : 'жок'}
            </Text>
          </View>
          {links[draft.id] ? (
            <>
              {hires[draft.id] && (
                <View style={{ gap: 2 }}>
                  <Text selectable style={{ color: colors.text }}>Логин: <Text style={{ fontWeight: '800' }}>{hires[draft.id].login}</Text></Text>
                  <Text selectable style={{ color: colors.text }}>
                    {hires[draft.id].password ? <>Сырсөз: <Text style={{ fontWeight: '800' }}>{hires[draft.id].password}</Text></> : 'Сырсөз: мурда түзүлгөн (бул жерде сакталган эмес)'}
                  </Text>
                  {!hires[draft.id].panelOpen && <Text style={{ color: '#B45309', fontWeight: '700', fontSize: 12 }}>🧪 Сынак айы — панел жабык («Аккаунту» барагынан ачасыз)</Text>}
                </View>
              )}
              <Button title="Аккаунтту ажыратуу" variant="outline" onPress={() => doUnlink(draft.id)} />
            </>
          ) : (
            <>
              <Text style={{ color: colors.muted, fontSize: 12 }}>Мастердин аккаунтун админ гана түзөт. Ал кардардын аккаунтунан өзүнчө: мастер ушул эле номер менен кардар катары да катталып жүрсө, ага тийбейт. Телефонун жазыңыз — сырсөз өзү түзүлөт, логин-сырсөздү мастерге өзүңүз бересиз.</Text>
              <Field label="Мастердин телефону (логин)" value={linkLogin} onChangeText={setLinkLogin} placeholder="0700 123 456" keyboardType="phone-pad" />
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Field label="Сырсөз" value={linkPass} onChangeText={setLinkPass} autoCapitalize="none" />
                </View>
                <Pressable onPress={() => setLinkPass(genPassword())} style={styles.regen} accessibilityLabel="Жаңы сырсөз">
                  <MaterialCommunityIcons name="refresh" size={22} color={colors.primary} />
                </Pressable>
              </View>
              <Button title="Аккаунт түзүү" icon="account-plus" disabled={linkBusy || linkLogin.replace(/\D/g, '').length < 9 || linkPass.length < 6} onPress={() => doCreate(draft)} />
            </>
          )}
          {linkMsg && <Text style={{ color: linkMsg.ok ? colors.success : colors.danger, fontSize: 13 }}>{linkMsg.text}</Text>}
        </View>
      )}
      <View style={styles.row}>
        <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>Кардарларга көрсөтүү</Text>
        <Switch value={draft.active} onValueChange={(v) => setDraft({ ...draft, active: v })} trackColor={{ true: colors.primary, false: colors.border }} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Жокко чыгаруу" variant="outline" style={{ flex: 1 }} onPress={() => setDraft(null)} />
        <Button title="Сактоо" icon="content-save" style={{ flex: 1 }} disabled={draft.name.trim().length < 2 || uploading} onPress={save} />
      </View>
    </Card>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
          Мастерлер башкы бетте жана «Оңдоо» бөлүмүндө сүрөттөрү менен көрүнөт. Кардар оңдоого жазылганда мастерди тандай алат.
        </Text>
        {error && <Text style={{ color: colors.danger }}>{error}</Text>}
        {saveMsg && !draft && <Text style={{ color: colors.success, fontWeight: '600' }}>{saveMsg}</Text>}

        {draft && !draft.id ? editor : !draft && <Button title="Мастер кошуу" icon="account-plus" onPress={() => setDraft(empty())} />}
        {masters.length === 0 && !draft && <Text style={styles.empty}>Азырынча мастер жок</Text>}

        {masters.map((m) =>
          draft?.id === m.id ? (
            <View key={m.id}>{editor}</View>
          ) : (
            <Card key={m.id} style={[styles.row, { gap: 12 }]}>
              <View style={styles.thumb}>
                {m.photoUrl ? (
                  <Image source={{ uri: m.photoUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                ) : (
                  <MaterialCommunityIcons name="account-hard-hat" size={30} color={colors.primary} />
                )}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.name}>{m.name}</Text>
                {!!m.specialty && <Text style={{ color: colors.primary, fontSize: 13 }}>{m.specialty}</Text>}
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  {[`⭐ ${m.rating.toFixed(1)}`, `${m.orders} заказ`, m.hoursFrom && m.hoursTo ? `${m.hoursFrom}–${m.hoursTo}` : '', m.branch].filter(Boolean).join(' · ')}
                </Text>
                {m.outcall && <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>🚗 Выезд{m.outcallNote ? `: ${m.outcallNote}` : ''}</Text>}
                {!m.active && <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700' }}>Жашырылган</Text>}
                {hires[m.id] && !hires[m.id].panelOpen ? (
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#B45309' }}>
                    🧪 Сынак айы · {trialDaysLeft(hires[m.id].trialUntil) > 0 ? `${trialDaysLeft(hires[m.id].trialUntil)} күн калды` : 'бүттү — панелди ачсаңыз болот'}
                  </Text>
                ) : (
                  <Text style={{ fontSize: 12, fontWeight: '700', color: logins[m.id] || links[m.id] ? colors.success : colors.muted }}>
                    {logins[m.id] ? `✉️ ${logins[m.id].email}${logins[m.id].state === 'invited' ? ' (али кире элек)' : ''}` : links[m.id] ? '🔑 Панелге кире алат' : '✉️ Gmail коюла элек'} · {payOf(pays, m.id).percent}%
                  </Text>
                )}
                <Pressable onPress={() => router.push({ pathname: '/admin/master/[id]', params: { id: m.id } })} style={styles.accBtn} accessibilityRole="button">
                  <MaterialCommunityIcons name="chart-box-outline" size={16} color="#fff" />
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>Аккаунту: заказдары</Text>
                </Pressable>
              </View>
              <View style={{ gap: 16, alignItems: 'center' }}>
                <Pressable hitSlop={8} onPress={() => setDraft(m)} accessibilityLabel="Өзгөртүү">
                  <MaterialCommunityIcons name="pencil" size={22} color={colors.primary} />
                </Pressable>
                {confirmId === m.id ? (
                  <Pressable hitSlop={8} onPress={() => run(() => deleteMaster(m.id))}>
                    <Text style={{ color: colors.danger, fontWeight: '800' }}>Ооба</Text>
                  </Pressable>
                ) : (
                  <Pressable hitSlop={8} onPress={() => setConfirmId(m.id)} accessibilityLabel="Өчүрүү">
                    <MaterialCommunityIcons name="trash-can-outline" size={22} color={colors.danger} />
                  </Pressable>
                )}
              </View>
            </Card>
          ),
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  gmailBox: { gap: 8, backgroundColor: '#F0FDF4', borderRadius: radius.md, padding: 12, borderWidth: 1.5, borderColor: colors.primary },
  h: { fontSize: 16, fontWeight: '800', color: colors.text },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center' },
  name: { fontWeight: '800', color: colors.text, fontSize: 16 },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 24 },
  photo: { height: 220, borderRadius: radius.lg, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photoBtn: { position: 'absolute', bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  regen: { width: 48, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  linkBox: { gap: 8, backgroundColor: colors.bg, borderRadius: radius.md, padding: 12, borderWidth: 1, borderColor: colors.border },
  outcall: { gap: 10, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12 },
  accBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: '#B45309', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginTop: 4 },
  thumb: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
