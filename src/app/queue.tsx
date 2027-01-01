import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, Chip, Field } from '../components/ui';
import { colors, radius } from '../config/theme';
import { useAccount } from '../context/AccountContext';
import { useContent } from '../context/ContentContext';
import { bishkekDay } from '../lib/masterWork';
import { beep, shortDate, getStorageCfg, StorageCfg, cancelTicket, fetchTicket, isOpenTicket, myTicketId, phoneOk, Q_SERVICES, QService, qServiceLabel, queueClosedNow, takeTicket, Ticket } from '../lib/queue';

// Тез тандоо: эмне иш керек
const QUICK: Record<QService, string[]> = {
  repair: ['Тормоз', 'Дөңгөлөк / камера', 'Батарея / заряд', 'Мотор', 'Контроллер', 'Диагностика'],
  parts: ['Камера', 'Покрышка', 'Заряддагыч', 'Тормоз колодка', 'Батарея'],
  rent: ['Ижарага алуу', 'Велосипед кайтаруу', 'Ижараны узартуу'],
  other: ['Кеңеш', 'Велосипед сатып алуу', 'Кепилдик'],
};

// Электрондук кезек: кардар номер алат (мисалы 310), кезеги келгенде билдирме жана үн.
// ?kiosk=1&branch=<точка> — точкадагы планшет: басып номер алат, номер 15 секунд чоң көрүнөт.
export default function QueuePage() {
  const { kiosk, branch: bParam } = useLocalSearchParams<{ kiosk?: string; branch?: string }>();
  if (kiosk && bParam) return <Kiosk branch={bParam} />;
  return <CustomerQueue initialBranch={bParam} />;
}

function useBranches() {
  const { branches, masters } = useContent();
  return useMemo(() => [...new Set([...branches.map((b) => b.name), ...masters.filter((m) => m.active).map((m) => m.branch)].filter(Boolean))], [branches, masters]);
}

function CustomerQueue({ initialBranch }: { initialBranch?: string }) {
  const { profile } = useAccount();
  const branches = useBranches();
  const [ticket, setTicket] = useState<Ticket | null | undefined>(undefined);
  const [branch, setBranch] = useState(initialBranch ?? '');
  const [service, setService] = useState<QService>('repair');
  const [name, setName] = useState(profile?.fullName ?? '');
  const [note, setNote] = useState('');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lastStatus = useRef<string | null>(null);
  const [cfg, setCfg] = useState<StorageCfg | null>(null);
  useEffect(() => {
    getStorageCfg().then(setCfg).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    const id = await myTicketId();
    if (!id) return setTicket(null);
    const t = await fetchTicket(id).catch(() => null);
    setTicket(t);
    if (t && (t.status === 'called' || t.status === 'hold' || t.status === 'ready') && lastStatus.current !== t.status && lastStatus.current !== null) beep();
    lastStatus.current = t?.status ?? null;
  }, []);
  useEffect(() => {
    load();
    const i = setInterval(load, 8000);
    return () => clearInterval(i);
  }, [load]);

  const take = async () => {
    setBusy(true);
    setErr(null);
    try {
      await takeTicket(branch, service, name, note, phone, { userId: profile?.id, source: 'online' });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ката');
    }
    setBusy(false);
  };

  if (ticket === undefined) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  const active = ticket && isOpenTicket(ticket.status);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: 'Кезек' }} />
      {active ? (
        <TicketCard t={ticket} onCancel={async () => { await cancelTicket(ticket.id); load(); }} />
      ) : (
        <>
          {ticket && ticket.status === 'done' && <Text style={styles.muted}>✅ {ticket.number}-номериңиз кабыл алынды. Рахмат!</Text>}
          {ticket && ticket.status === 'left' && <Text style={styles.muted}>🚲 {ticket.number}-номер: велосипедиңизди оңдотпой алып кеттиңиз. Кайра келсеңиз, жаңы номер алыңыз.</Text>}
          <Card style={{ gap: 12 }}>
            <Text style={styles.h}>🎫 Точкада кезек алуу</Text>
            <Text style={styles.muted}>Номер алып, кезегиңиз келгенче иш-милдетиңизди жасай бериңиз. Кезегиңиз жакындаганда колдонмо билдирет.</Text>
            <Text style={styles.lbl}>Кайсы точка?</Text>
            <View style={styles.row}>
              {branches.map((b) => (
                <Chip key={b} label={`📍 ${b}`} active={branch === b} onPress={() => setBranch(b)} />
              ))}
            </View>
            <Text style={styles.lbl}>Эмне үчүн?</Text>
            <View style={styles.row}>
              {Q_SERVICES.map((s) => (
                <Chip key={s.id} label={`${s.icon} ${s.label}`} active={service === s.id} onPress={() => { setService(s.id); setNote(''); }} />
              ))}
            </View>
            <Text style={styles.lbl}>Эмне иш керек?</Text>
            <View style={styles.row}>
              {QUICK[service].map((q) => (
                <Chip key={q} label={q} active={note === q} onPress={() => setNote(note === q ? '' : q)} />
              ))}
            </View>
            <Field label="Же өзүңүз жазыңыз" value={note} onChangeText={setNote} maxLength={120} placeholder="Мисалы: арткы тормоз иштебейт" />
            <Text style={styles.muted}>Бул жазуу точкадагы экранда номериңиз менен көрүнөт — атыңызды же телефонуңузду жазбаңыз.</Text>
            <Field label="Атыңыз (милдеттүү эмес)" value={name} onChangeText={setName} maxLength={60} placeholder="Мисалы: Бакыт" />
            <Field label="Телефон номериңиз" value={phone} onChangeText={setPhone} maxLength={20} keyboardType="phone-pad" placeholder="+996 700 123 456" />
            <Text style={styles.muted}>Телефонуңузду мастер гана көрөт — кезегиңиз жылса же суроо болсо чалат. Экранга чыкпайт.</Text>
            {cfg && service === 'repair' && (
              <Text style={styles.rule}>📦 Оңдолгон велосипед даяр болгондон кийин {cfg.freeDays} күн акысыз сакталат. Андан кийин күнүнө {cfg.perDay} сом сактоо акысы кошулат.</Text>
            )}
            {queueClosedNow() && <Text style={styles.night}>🌙 20:00дө точкада уборка башталат — азыр алган номериңиз эртеңки кезекке жазылат.</Text>}
            {!!err && <Text style={{ color: colors.danger, fontWeight: '700' }}>{err}</Text>}
            <Button title={busy ? '…' : 'Номер алуу'} icon="ticket-confirmation" onPress={take} disabled={busy || !branch || !phoneOk(phone)} />
          </Card>
        </>
      )}
    </ScrollView>
  );
}

function TicketCard({ t, onCancel }: { t: Ticket; onCancel: () => void }) {
  const called = t.status === 'called' || t.status === 'serving' || t.status === 'hold' || t.status === 'ready';
  const later = !!t.today && t.day > t.today;
  const [ask, setAsk] = useState(false);
  return (
    <Card style={[styles.ticket, called && { backgroundColor: '#DCFCE7', borderColor: colors.success }]}>
      <Text style={styles.tLbl}>Сиздин номериңиз</Text>
      <Text style={[styles.num, called && { color: colors.success }]}>{t.number}</Text>
      <Text style={styles.tSub}>
        📍 {t.branch} · {qServiceLabel(t.service)}
      </Text>
      {!!t.note && <Text style={styles.noteT}>📝 {t.note}</Text>}
      {!!t.movedFrom && t.status === 'waiting' && <Text style={styles.night}>🌙 Кечээ {t.closeHour ?? 20}:00дө точка жабылып (уборка), кезегиңиз ушул күнгө жылдырылды. Номериңиз ошол эле.</Text>}
      {later && t.status === 'waiting' && <Text style={styles.night}>📅 Эртеңки кезек · {t.day}. Точка ачылганда чакырылат.</Text>}
      {t.status === 'ready' ? (
        <View style={{ gap: 6, alignItems: 'center' }}>
          <Text style={styles.calledT}>✅ Велосипедиңиз даяр! Алып кетиңиз.</Text>
          {t.fee ? (
            <Text style={[styles.rule, { backgroundColor: '#FEE2E2', color: '#991B1B' }]}>⚠️ Акысыз мөөнөт {shortDate(t.freeUntil)} бүттү. Сактоо акысы азыр: {t.fee} сом (күнүнө {t.perDay} сом кошулат).</Text>
          ) : (
            <Text style={styles.rule}>📦 {shortDate(t.freeUntil)} чейин акысыз сакталат. Андан кийин күнүнө {t.perDay} сом.</Text>
          )}
        </View>
      ) : t.status === 'hold' ? (
        <Text style={[styles.calledT, { color: '#B45309' }]}>⏸ Мастер {t.masterName} сиздин жообуңузду күтүп жатат{'\n'}Точкага келиңиз же мастерге чалыңыз.</Text>
      ) : t.status === 'serving' ? (
        <Text style={styles.calledT}>🔧 Ишиңиз жасалып жатат{t.masterName ? ` · ${t.masterName}` : ''}</Text>
      ) : called ? (
        <Text style={styles.calledT}>🔔 Кезегиңиз келди!{t.masterName ? `\nМастер ${t.masterName} сизди күтүп жатат` : ''}</Text>
      ) : (
        <Text style={styles.ahead}>{t.ahead === 0 ? '👉 Сиз кийинкисиз' : `Алдыңызда ${t.ahead} адам`}</Text>
      )}
      <Text style={styles.muted}>Бул бет өзү жаңыланып турат. Экрандан да номериңизди караңыз.</Text>
      {t.status === 'waiting' &&
        (ask ? (
          <View style={styles.row}>
            <Button title="Жок" variant="outline" onPress={() => setAsk(false)} style={{ flex: 1 }} />
            <Button title="Ооба, баш тартам" onPress={onCancel} style={{ flex: 1 }} />
          </View>
        ) : (
          <Pressable onPress={() => setAsk(true)} accessibilityRole="button">
            <Text style={{ color: colors.danger, fontWeight: '800' }}>Кезектен баш тартуу</Text>
          </Pressable>
        ))}
    </Card>
  );
}

// Точкадагы планшет (офлайн номер): 1) эмне үчүн 2) эмне иш (тез тандоо же жазуу) 3) номер
function Kiosk({ branch }: { branch: string }) {
  const [shown, setShown] = useState<{ number: number; ahead: number; note: string; later: boolean } | null>(null);
  const [svc, setSvc] = useState<QService | null>(null);
  const [note, setNote] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.classList.add('tv');
    return () => document.documentElement.classList.remove('tv');
  }, []);
  // Эч ким баспаса баш бетке кайтат
  useEffect(() => {
    if (!shown && !svc) return;
    const t = setTimeout(() => {
      setShown(null);
      setSvc(null);
      setNote('');
      setPhone('');
    }, shown ? 15000 : 60000);
    return () => clearTimeout(t);
  }, [shown, svc, note, phone]);
  const take = async () => {
    if (!svc) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await takeTicket(branch, svc, '', note, phone, { remember: false, source: 'offline' });
      setShown({ number: r.number, ahead: r.ahead, note, later: r.day !== bishkekDay() });
      setSvc(null);
      setNote('');
      setPhone('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ката');
    }
    setBusy(false);
  };
  return (
    <View style={styles.kiosk}>
      <Stack.Screen options={{ headerShown: false, title: 'Кезек' }} />
      {shown ? (
        <Pressable style={styles.kShow} onPress={() => setShown(null)} accessibilityRole="button">
          <Text style={styles.kLbl}>Сиздин номериңиз</Text>
          <Text style={styles.kNum}>{shown.number}</Text>
          {!!shown.note && <Text style={styles.kSub}>📝 {shown.note}</Text>}
          {shown.later ? (
            <Text style={styles.kSub}>🌙 Эртеңки кезек — точка эртең ачылганда чакырылат</Text>
          ) : (
            <Text style={styles.kSub}>{shown.ahead === 0 ? 'Сиз кийинкисиз' : `Алдыңызда ${shown.ahead} адам`}</Text>
          )}
          <Text style={styles.kHint}>📸 Номериңизди эстеп калыңыз же сүрөткө тартып алыңыз. Экрандан чакырылганын караңыз.</Text>
        </Pressable>
      ) : svc ? (
        <View style={{ gap: 16, alignItems: 'center', width: '100%', maxWidth: 820 }}>
          <Text style={styles.kTitle}>Эмне иш керек?</Text>
          <View style={[styles.row, { justifyContent: 'center' }]}>
            {QUICK[svc].map((q) => (
              <Pressable key={q} onPress={() => setNote(note === q ? '' : q)} style={[styles.kChip, note === q && styles.kChipOn]} accessibilityRole="button">
                <Text style={styles.kChipT}>{q}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput style={styles.kIn} value={note} onChangeText={setNote} maxLength={120} placeholder="Же бул жерге жазыңыз…" placeholderTextColor="#6B7280" accessibilityLabel="Эмне иш" />
          <Text style={styles.kSub}>📞 Телефон номериңиз (экранга чыкпайт)</Text>
          <TextInput style={styles.kIn} value={phone} onChangeText={setPhone} maxLength={20} keyboardType="phone-pad" placeholder="+996 700 123 456" placeholderTextColor="#6B7280" accessibilityLabel="Телефон" />
          <Pressable style={[styles.kBtn, (busy || !phoneOk(phone)) && { opacity: 0.5 }]} disabled={busy || !phoneOk(phone)} onPress={take} accessibilityRole="button">
            <Text style={styles.kBtnT}>🎫 Номер алуу</Text>
          </Pressable>
          <Pressable onPress={() => { setSvc(null); setNote(''); }} accessibilityRole="button">
            <Text style={{ color: '#9CA3AF', fontSize: 22, fontWeight: '800' }}>← Артка</Text>
          </Pressable>
          {!!err && <Text style={{ color: '#FCA5A5', fontSize: 20, fontWeight: '800' }}>{err}</Text>}
        </View>
      ) : (
        <View style={{ gap: 18, alignItems: 'center', width: '100%', maxWidth: 720 }}>
          <Text style={styles.kTitle}>🎫 Кезек алуу</Text>
          <Text style={styles.kSub}>📍 {branch} · Эмне үчүн келдиңиз?</Text>
          {queueClosedNow() && <Text style={[styles.kSub, { color: '#FDE68A' }]}>🌙 20:00 — уборка. Азыр алган номер эртеңки кезекке жазылат.</Text>}
          {Q_SERVICES.map((s) => (
            <Pressable key={s.id} style={styles.kBtn} onPress={() => setSvc(s.id)} accessibilityRole="button">
              <Text style={styles.kBtnT}>
                {s.icon} {s.label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 18, fontWeight: '900', color: colors.text },
  lbl: { fontWeight: '800', color: colors.text },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  ticket: { alignItems: 'center', gap: 8, borderWidth: 2, borderColor: colors.primary, paddingVertical: 24 },
  tLbl: { color: colors.muted, fontWeight: '800', fontSize: 15 },
  num: { fontSize: 96, fontWeight: '900', color: colors.primary, letterSpacing: 2 },
  tSub: { color: colors.text, fontWeight: '700' },
  ahead: { fontSize: 20, fontWeight: '900', color: colors.text },
  night: { color: '#1E3A8A', backgroundColor: '#DBEAFE', borderRadius: radius.md, padding: 10, fontWeight: '700', textAlign: 'center' },
  rule: { color: '#92400E', backgroundColor: '#FEF3C7', borderRadius: radius.md, padding: 10, fontWeight: '700', textAlign: 'center' },
  noteT: { fontSize: 16, fontWeight: '700', color: colors.text, textAlign: 'center' },
  calledT: { fontSize: 20, fontWeight: '900', color: colors.success, textAlign: 'center' },
  kiosk: { flex: 1, backgroundColor: '#0B1410', alignItems: 'center', justifyContent: 'center', padding: 24 },
  kTitle: { color: '#fff', fontSize: 44, fontWeight: '900' },
  kSub: { color: '#BBF7D0', fontSize: 24, fontWeight: '700', textAlign: 'center' },
  kBtn: { width: '100%', backgroundColor: '#15803D', borderRadius: radius.lg, paddingVertical: 28, alignItems: 'center' },
  kBtnT: { color: '#fff', fontSize: 30, fontWeight: '900' },
  kChip: { borderWidth: 2, borderColor: '#15803D', borderRadius: 999, paddingHorizontal: 22, paddingVertical: 14 },
  kChipOn: { backgroundColor: '#15803D' },
  kChipT: { color: '#fff', fontSize: 22, fontWeight: '800' },
  kIn: { width: '100%', backgroundColor: '#fff', borderRadius: radius.lg, paddingHorizontal: 18, paddingVertical: 16, fontSize: 22 },
  kShow: { alignItems: 'center', gap: 14 },
  kLbl: { color: '#BBF7D0', fontSize: 30, fontWeight: '800' },
  kNum: { color: '#fff', fontSize: 180, fontWeight: '900', letterSpacing: 4 },
  kHint: { color: '#9CA3AF', fontSize: 20, textAlign: 'center', maxWidth: 640 },
});
