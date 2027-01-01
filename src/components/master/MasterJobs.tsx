import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { docUrl } from '../../lib/account';
import { formatPrice } from '../../lib/format';
import { PickedMedia, pickPhotos, takePhoto } from '../../lib/listings';
import { addJob, checkJob, daySum, deleteJob, fetchJobs, JOB_KINDS, JOB_METHODS, JobKind, JobMethod, JobPaidTo, jobSum, kindOf, MasterJob, methodLabel, needsReceipt, uploadJobPhoto } from '../../lib/masterJobs';
import { bishkekDay, hhmm } from '../../lib/masterWork';
import { Button, Card, Chip } from '../ui';

const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const dayLabel = (d: string) => {
  const today = bishkekDay();
  const yest = bishkekDay(new Date(Date.now() - 86400000));
  const [, m, dd] = d.split('-');
  const s = `${Number(dd)}-${MONTHS[Number(m) - 1]}`;
  return d === today ? `Бүгүн · ${s}` : d === yest ? `Кечээ · ${s}` : s;
};
const shiftDay = (d: string, n: number) => {
  const x = new Date(d + 'T00:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const num = (s: string) => parseInt(s.replace(/\D/g, ''), 10) || 0;

// Жабык сүрөт (чек / иш): басканда чоң ачылат
function Photo({ path, label }: { path: string; label: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    docUrl(path).then(setUrl).catch(() => {});
  }, [path]);
  return (
    <Pressable onPress={() => url && Linking.openURL(url).catch(() => {})} style={styles.photoBox} accessibilityRole="imagebutton" accessibilityLabel={label}>
      {url ? <Image source={{ uri: url }} style={styles.photo} resizeMode="cover" /> : <ActivityIndicator color={colors.primary} />}
      <Text style={styles.photoLbl}>{label}</Text>
    </Pressable>
  );
}

// Сүрөт тандоо: камера же галерея
function PhotoPick({ title, value, onChange, required }: { title: string; value: PickedMedia | null; onChange: (m: PickedMedia | null) => void; required?: boolean }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.lbl}>
        {title}
        {required ? <Text style={{ color: colors.danger }}> *</Text> : <Text style={styles.muted}> (милдеттүү эмес)</Text>}
      </Text>
      {value ? (
        <View style={styles.row}>
          <Image source={{ uri: value.base64 ? `data:${value.mime};base64,${value.base64}` : value.uri }} style={styles.thumb} />
          <Pressable onPress={() => onChange(null)} accessibilityRole="button">
            <Text style={{ color: colors.danger, fontWeight: '800' }}>✕ Алып салуу</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.row}>
          <Button title="Сүрөткө тартуу" icon="camera" variant={required ? 'primary' : 'outline'} onPress={async () => onChange(await takePhoto().catch(() => null))} style={{ flex: 1 }} />
          <Button title="Галерея" icon="image" variant="outline" onPress={async () => onChange((await pickPhotos(1).catch(() => []))[0] ?? null)} style={{ flex: 1 }} />
        </View>
      )}
    </View>
  );
}

// Мастер: жаңы жумуш кошуу
export function MasterJobForm({ masterId, onSaved }: { masterId: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<JobKind>('repair');
  const [title, setTitle] = useState('');
  const [customer, setCustomer] = useState('');
  const [services, setServices] = useState('');
  const [parts, setParts] = useState('');
  const [method, setMethod] = useState<JobMethod>('cash');
  const [paidTo, setPaidTo] = useState<JobPaidTo>('jorgo');
  const [receipt, setReceipt] = useState<PickedMedia | null>(null);
  const [photo, setPhoto] = useState<PickedMedia | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const total = num(services) + num(parts);
  const needR = needsReceipt(method) && total > 0;
  const valid = title.trim().length >= 2 && (method === 'unpaid' || total > 0) && (!needR || !!receipt);

  const reset = () => {
    setTitle('');
    setCustomer('');
    setServices('');
    setParts('');
    setMethod('cash');
    setPaidTo('jorgo');
    setReceipt(null);
    setPhoto(null);
    setNote('');
  };
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = receipt ? await uploadJobPhoto(receipt, 'receipt') : '';
      const p = photo ? await uploadJobPhoto(photo, 'job') : '';
      await addJob(masterId, { kind, title, customer, servicesSum: num(services), partsSum: num(parts), method, paidTo, receipt: r, photo: p, note });
      reset();
      setOpen(false);
      setMsg('✅ Жазылды — админге көрүндү');
      onSaved();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Ката');
    }
    setBusy(false);
  };

  if (!open)
    return (
      <View style={{ gap: 6 }}>
        <Button title="Жумуш кошуу (чек менен)" icon="plus-circle" onPress={() => { setOpen(true); setMsg(null); }} />
        {!!msg && <Text style={{ fontWeight: '700', color: msg.startsWith('✅') ? colors.success : colors.danger }}>{msg}</Text>}
      </View>
    );

  return (
    <View style={styles.form}>
      <Text style={styles.lbl}>Эмне иш?</Text>
      <View style={styles.row}>
        {JOB_KINDS.map((k) => (
          <Chip key={k.id} label={`${k.icon} ${k.label}`} active={kind === k.id} onPress={() => setKind(k.id)} />
        ))}
      </View>
      <TextInput style={styles.in} value={title} onChangeText={setTitle} maxLength={200} placeholder="Мисалы: тормоз колодка алмаштырдым, камера сатылды" placeholderTextColor={colors.muted} accessibilityLabel="Эмне иш кылдыңыз" />
      <TextInput style={styles.in} value={customer} onChangeText={setCustomer} maxLength={100} placeholder="Кардар (аты же велосипеди) — милдеттүү эмес" placeholderTextColor={colors.muted} accessibilityLabel="Кардар" />
      <View style={styles.row}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.lbl}>Иштин акысы (услуга)</Text>
          <TextInput style={styles.in} value={services} onChangeText={(v) => setServices(v.replace(/\D/g, '').slice(0, 7))} keyboardType="number-pad" placeholder="0" placeholderTextColor={colors.muted} accessibilityLabel="Иштин акысы" />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.lbl}>Запчасть</Text>
          <TextInput style={styles.in} value={parts} onChangeText={(v) => setParts(v.replace(/\D/g, '').slice(0, 7))} keyboardType="number-pad" placeholder="0" placeholderTextColor={colors.muted} accessibilityLabel="Запчасть" />
        </View>
      </View>
      <Text style={styles.total}>Жалпы: {formatPrice(total)}</Text>

      <Text style={styles.lbl}>Кардар кантип төлөдү?</Text>
      <View style={styles.row}>
        {JOB_METHODS.map((m) => (
          <Chip key={m.id} label={m.label} active={method === m.id} onPress={() => setMethod(m.id)} />
        ))}
      </View>
      {method !== 'unpaid' && (
        <>
          <Text style={styles.lbl}>Акча кимге түштү?</Text>
          <View style={styles.row}>
            <Chip label="Jorgo'нун кассасына / эсебине" active={paidTo === 'jorgo'} onPress={() => setPaidTo('jorgo')} />
            <Chip label="Өзүмө (мастерге)" active={paidTo === 'master'} onPress={() => setPaidTo('master')} />
          </View>
        </>
      )}

      <PhotoPick title="🧾 Чектин сүрөтү" value={receipt} onChange={setReceipt} required={needR} />
      <PhotoPick title="📷 Иштин сүрөтү" value={photo} onChange={setPhoto} />
      <TextInput style={styles.in} value={note} onChangeText={setNote} maxLength={500} placeholder="Кошумча (милдеттүү эмес)" placeholderTextColor={colors.muted} accessibilityLabel="Кошумча" />
      {needR && !receipt && <Text style={{ color: colors.danger, fontWeight: '700' }}>{methodLabel(method)} менен төлөнсө, чектин сүрөтү милдеттүү.</Text>}
      {!!msg && <Text style={{ fontWeight: '700', color: colors.danger }}>{msg}</Text>}
      <View style={styles.row}>
        <Button title="Жок" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
        <Button title={busy ? 'Жүктөлүүдө…' : 'Сактоо'} icon="content-save" onPress={save} disabled={busy || !valid} style={{ flex: 2 }} />
      </View>
    </View>
  );
}

const STATUS: Record<MasterJob['status'], { t: string; c: string }> = {
  new: { t: '⏳ Текшериле элек', c: '#B45309' },
  checked: { t: '✅ Текшерилди', c: colors.success },
  problem: { t: '⚠️ Маселе бар', c: colors.danger },
};

function JobRow({ j, admin, canDelete, onChanged }: { j: MasterJob; admin?: boolean; canDelete?: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [askNote, setAskNote] = useState(false);
  const [note, setNote] = useState('');
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      onChanged();
    } catch {
      // жаңыланганда көрүнөт
    }
    setBusy(false);
  };
  const k = kindOf(j.kind);
  return (
    <View style={styles.job}>
      <View style={styles.row}>
        <Text style={{ fontSize: 18 }}>{k.icon}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.jobT}>{j.title}</Text>
          <Text style={styles.muted}>
            {hhmm(j.createdAt)} · {k.label}
            {j.customer ? ` · ${j.customer}` : ''}
          </Text>
        </View>
        <Text style={styles.jobSum}>{formatPrice(jobSum(j))}</Text>
      </View>
      <Text style={styles.line}>
        💳 <Text style={{ fontWeight: '800' }}>{methodLabel(j.method)}</Text>
        {j.method !== 'unpaid' && (j.paidTo === 'master' ? <Text style={{ color: '#B45309', fontWeight: '800' }}> · акча мастерде</Text> : " · Jorgo'го")}
        {j.partsSum > 0 || j.servicesSum > 0 ? ` · иш ${formatPrice(j.servicesSum)} + запчасть ${formatPrice(j.partsSum)}` : ''}
      </Text>
      {!!j.note && <Text style={styles.muted}>«{j.note}»</Text>}
      {(!!j.receipt || !!j.photo) && (
        <View style={styles.row}>
          {!!j.receipt && <Photo path={j.receipt} label="🧾 Чек" />}
          {!!j.photo && <Photo path={j.photo} label="📷 Иш" />}
        </View>
      )}
      {!j.receipt && j.method !== 'unpaid' && <Text style={{ color: '#B45309', fontSize: 12.5 }}>Чек жок</Text>}
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Text style={{ fontWeight: '800', color: STATUS[j.status].c, fontSize: 13 }}>
          {STATUS[j.status].t}
          {j.adminNote ? ` · «${j.adminNote}»` : ''}
        </Text>
        {canDelete && !busy && (
          <Pressable onPress={() => run(() => deleteJob(j.id))} hitSlop={8} accessibilityLabel="Өчүрүү">
            <MaterialCommunityIcons name="delete-outline" size={20} color={colors.danger} />
          </Pressable>
        )}
      </View>
      {admin && j.status === 'new' && !askNote && (
        <View style={styles.row}>
          <Button title="Текшерилди ✅" onPress={() => run(() => checkJob(j.id, true))} disabled={busy} style={{ flex: 1 }} />
          <Button title="Маселе бар" variant="outline" onPress={() => setAskNote(true)} disabled={busy} style={{ flex: 1 }} />
        </View>
      )}
      {askNote && j.status === 'new' && (
        <View style={{ gap: 6 }}>
          <TextInput style={styles.in} value={note} onChangeText={setNote} maxLength={300} placeholder="Эмне маселе? (мастерге билдирме барат)" placeholderTextColor={colors.muted} />
          <View style={styles.row}>
            <Button title="Жок" variant="outline" onPress={() => setAskNote(false)} style={{ flex: 1 }} />
            <Button title="Жөнөтүү" onPress={() => run(async () => { await checkJob(j.id, false, note); setAskNote(false); })} disabled={busy} style={{ flex: 2 }} />
          </View>
        </View>
      )}
    </View>
  );
}

// Бир күндүн иши: күн тандоо, жыйынтык (төлөм жолу боюнча), тизме. Мастерге бүгүн — кошуу формасы.
export function DayJobs({ masterId, admin, refreshKey, onChanged }: { masterId: string; admin?: boolean; refreshKey?: unknown; onChanged?: () => void }) {
  const today = bishkekDay();
  const [day, setDay] = useState(today);
  const [jobs, setJobs] = useState<MasterJob[] | null>(null);
  const load = useCallback(() => {
    fetchJobs(day, masterId)
      .then((l) => setJobs(l.filter((j) => j.day === day)))
      .catch(() => setJobs([]));
  }, [day, masterId]);
  useEffect(load, [load, refreshKey]);
  const changed = () => {
    load();
    onChanged?.();
  };
  const s = daySum(jobs ?? []);
  return (
    <Card style={{ gap: 10 }}>
      <Text style={styles.h}>🧾 {admin ? 'Ижарадан башка иштери' : 'Бүгүнкү иштерим (ижарадан башка)'}</Text>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Pressable onPress={() => setDay(shiftDay(day, -1))} hitSlop={8} accessibilityLabel="Мурунку күн" style={styles.nav}>
          <MaterialCommunityIcons name="chevron-left" size={26} color={colors.primary} />
        </Pressable>
        <Text style={styles.day}>{dayLabel(day)}</Text>
        <Pressable onPress={() => day < today && setDay(shiftDay(day, 1))} hitSlop={8} accessibilityLabel="Кийинки күн" style={[styles.nav, day >= today && { opacity: 0.3 }]} disabled={day >= today}>
          <MaterialCommunityIcons name="chevron-right" size={26} color={colors.primary} />
        </Pressable>
      </View>
      {!admin && day === today && <MasterJobForm masterId={masterId} onSaved={changed} />}
      {jobs === null ? (
        <ActivityIndicator color={colors.primary} />
      ) : jobs.length === 0 ? (
        <Text style={styles.muted}>Бул күнү жазылган иш жок.</Text>
      ) : (
        <>
          <View style={styles.sum}>
            <Text style={styles.sumBig}>
              {s.count} иш · {formatPrice(s.total)}
            </Text>
            <Text style={styles.line}>
              Иштин акысы {formatPrice(s.services)} · запчасть {formatPrice(s.parts)}
            </Text>
            <Text style={styles.line}>
              {JOB_METHODS.filter((m) => s.byMethod[m.id])
                .map((m) => `${m.label}: ${formatPrice(s.byMethod[m.id] ?? 0)}`)
                .join(' · ')}
            </Text>
            {s.atMaster > 0 && <Text style={{ color: '#B45309', fontWeight: '800' }}>💰 Мастердин колунда: {formatPrice(s.atMaster)}</Text>}
            {s.noReceipt > 0 && <Text style={{ color: '#B45309' }}>Чексиз: {s.noReceipt}</Text>}
          </View>
          {jobs.map((j) => (
            <JobRow key={j.id} j={j} admin={admin} canDelete={admin || (j.status === 'new' && j.day === today)} onChanged={changed} />
          ))}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  h: { fontWeight: '900', color: colors.text, fontSize: 16 },
  lbl: { fontWeight: '800', color: colors.text, fontSize: 13.5 },
  muted: { color: colors.muted, fontSize: 12.5 },
  line: { color: colors.text, fontSize: 13.5, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  form: { gap: 10, backgroundColor: colors.bg, borderRadius: radius.md, padding: 12 },
  in: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text, backgroundColor: '#fff' },
  total: { fontWeight: '900', fontSize: 17, color: colors.primary },
  thumb: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.bg },
  job: { gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  jobT: { fontWeight: '900', color: colors.text, fontSize: 15 },
  jobSum: { fontWeight: '900', color: colors.text, fontSize: 16 },
  photoBox: { width: 96, gap: 2, alignItems: 'center' },
  photo: { width: 96, height: 128, borderRadius: radius.md, backgroundColor: colors.bg },
  photoLbl: { fontSize: 12, color: colors.muted },
  nav: { padding: 4 },
  day: { fontWeight: '900', fontSize: 16, color: colors.text },
  sum: { gap: 3, backgroundColor: '#F0FDF4', borderRadius: radius.md, padding: 10 },
  sumBig: { fontWeight: '900', fontSize: 17, color: colors.text },
});
