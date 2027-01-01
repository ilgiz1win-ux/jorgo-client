import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Chip, Field } from '../components/ui';
import { colors, radius } from '../config/theme';
import { useAccount } from '../context/AccountContext';
import { useContent } from '../context/ContentContext';
import { beep, cancelTicket, fetchTicket, myTicketId, Q_SERVICES, QService, qServiceLabel, takeTicket, Ticket } from '../lib/queue';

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
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lastStatus = useRef<string | null>(null);

  const load = useCallback(async () => {
    const id = await myTicketId();
    if (!id) return setTicket(null);
    const t = await fetchTicket(id).catch(() => null);
    setTicket(t);
    if (t && t.status === 'called' && lastStatus.current === 'waiting') beep();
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
      await takeTicket(branch, service, name, { userId: profile?.id });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ката');
    }
    setBusy(false);
  };

  if (ticket === undefined) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  const active = ticket && (ticket.status === 'waiting' || ticket.status === 'called');

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: 'Кезек' }} />
      {active ? (
        <TicketCard t={ticket} onCancel={async () => { await cancelTicket(ticket.id); load(); }} />
      ) : (
        <>
          {ticket && ticket.status === 'done' && <Text style={styles.muted}>✅ {ticket.number}-номериңиз кабыл алынды. Рахмат!</Text>}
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
                <Chip key={s.id} label={`${s.icon} ${s.label}`} active={service === s.id} onPress={() => setService(s.id)} />
              ))}
            </View>
            <Field label="Атыңыз (милдеттүү эмес)" value={name} onChangeText={setName} maxLength={60} placeholder="Мисалы: Бакыт" />
            {!!err && <Text style={{ color: colors.danger, fontWeight: '700' }}>{err}</Text>}
            <Button title={busy ? '…' : 'Номер алуу'} icon="ticket-confirmation" onPress={take} disabled={busy || !branch} />
          </Card>
        </>
      )}
    </ScrollView>
  );
}

function TicketCard({ t, onCancel }: { t: Ticket; onCancel: () => void }) {
  const called = t.status === 'called';
  const [ask, setAsk] = useState(false);
  return (
    <Card style={[styles.ticket, called && { backgroundColor: '#DCFCE7', borderColor: colors.success }]}>
      <Text style={styles.tLbl}>Сиздин номериңиз</Text>
      <Text style={[styles.num, called && { color: colors.success }]}>{t.number}</Text>
      <Text style={styles.tSub}>
        📍 {t.branch} · {qServiceLabel(t.service)}
      </Text>
      {called ? (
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

// Точкадагы планшет
function Kiosk({ branch }: { branch: string }) {
  const [shown, setShown] = useState<{ number: number; ahead: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.classList.add('tv');
    return () => document.documentElement.classList.remove('tv');
  }, []);
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), 15000);
    return () => clearTimeout(t);
  }, [shown]);
  const take = async (s: QService) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await takeTicket(branch, s, '', { remember: false });
      setShown({ number: r.number, ahead: r.ahead });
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
          <Text style={styles.kSub}>{shown.ahead === 0 ? 'Сиз кийинкисиз' : `Алдыңызда ${shown.ahead} адам`}</Text>
          <Text style={styles.kHint}>📸 Номериңизди эстеп калыңыз же сүрөткө тартып алыңыз. Экрандан чакырылганын караңыз.</Text>
        </Pressable>
      ) : (
        <View style={{ gap: 18, alignItems: 'center', width: '100%', maxWidth: 720 }}>
          <Text style={styles.kTitle}>🎫 Кезек алуу</Text>
          <Text style={styles.kSub}>📍 {branch} · Эмне үчүн келдиңиз?</Text>
          {Q_SERVICES.map((s) => (
            <Pressable key={s.id} style={[styles.kBtn, busy && { opacity: 0.6 }]} disabled={busy} onPress={() => take(s.id)} accessibilityRole="button">
              <Text style={styles.kBtnT}>
                {s.icon} {s.label}
              </Text>
            </Pressable>
          ))}
          {!!err && <Text style={{ color: '#FCA5A5', fontSize: 20, fontWeight: '800' }}>{err}</Text>}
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
  calledT: { fontSize: 20, fontWeight: '900', color: colors.success, textAlign: 'center' },
  kiosk: { flex: 1, backgroundColor: '#0B1410', alignItems: 'center', justifyContent: 'center', padding: 24 },
  kTitle: { color: '#fff', fontSize: 44, fontWeight: '900' },
  kSub: { color: '#BBF7D0', fontSize: 24, fontWeight: '700', textAlign: 'center' },
  kBtn: { width: '100%', backgroundColor: '#15803D', borderRadius: radius.lg, paddingVertical: 28, alignItems: 'center' },
  kBtnT: { color: '#fff', fontSize: 30, fontWeight: '900' },
  kShow: { alignItems: 'center', gap: 14 },
  kLbl: { color: '#BBF7D0', fontSize: 30, fontWeight: '800' },
  kNum: { color: '#fff', fontSize: 180, fontWeight: '900', letterSpacing: 4 },
  kHint: { color: '#9CA3AF', fontSize: 20, textAlign: 'center', maxWidth: 640 },
});
