import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useCatalog } from '../../context/CatalogContext';
import { useContent } from '../../context/ContentContext';
import { addBikeRepair, BikeRepair, lineSum, payMethodLabel, priceNum, REPAIR_PAY_METHODS, RepairLine, RepairPayer, RepairPayMethod, RepairResult, repairTotal } from '../../lib/bikeRepairs';
import { fmtSom } from '../../lib/wallet';
import { Button, Chip, Field } from '../ui';

// Ремонттолуучу велосипед: Jorgo'нуку (rentals) же өнөктөштүкү (listingId + ээси)
export type RepairBike = { id: string; name: string; listingId?: string; ownerId?: string; ownerName?: string };
export type RepairRenter = { name: string; userId?: string };

// Точкада ижара велосипедин ремонттоо: запчасть, кызмат, мастер, ким төлөйт
export function BikeRepairForm({ bike, rent, balance, onDone, onCancel }: { bike: RepairBike; rent: RepairRenter | null; balance: number | null; onDone: (r: RepairResult) => void; onCancel: () => void }) {
  const { role, branch: myBranch, master: me } = useAdminAuth();
  const { branches, masters } = useContent();
  const { products, services: catalogServices } = useCatalog();
  const [branch, setBranch] = useState(role === 'branch' ? myBranch : '');
  const [master, setMaster] = useState(me?.name ?? '');
  const [parts, setParts] = useState<RepairLine[]>([]);
  const [services, setServices] = useState<RepairLine[]>([]);
  const [q, setQ] = useState('');
  const [payer, setPayer] = useState<RepairPayer | null>(null);
  const [paid, setPaid] = useState('');
  const [method, setMethod] = useState<RepairPayMethod | ''>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const total = repairTotal(parts, services);
  const paidNum = Math.min(total, Math.max(0, Number(paid.replace(/\D/g, '')) || 0));
  const debt = payer === 'renter' ? total - paidNum : 0;
  const branchMasters = masters.filter((m) => m.active && (!branch || !m.branch || m.branch === branch));
  const found = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return products.filter((p) => p.name.toLowerCase().includes(s)).slice(0, 8);
  }, [q, products]);

  const setLine = (list: RepairLine[], set: (l: RepairLine[]) => void, i: number, patch: Partial<RepairLine>) => set(list.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const lines = parts.filter((l) => l.name.trim()).length + services.filter((l) => l.name.trim()).length;

  const missing = [
    !branch && 'точка',
    !master.trim() && 'мастер',
    lines === 0 && 'запчасть же кызмат',
    !payer && 'ким төлөйт',
    payer === 'renter' && paidNum > 0 && !method && 'кантип төлөдү',
    payer === 'renter' && debt > 0 && !rent?.userId && 'кардардын аккаунту жок — толук алыңыз',
  ].filter(Boolean) as string[];

  const save = async () => {
    if (!payer) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await addBikeRepair({ bikeId: bike.id, listingId: bike.listingId, ownerId: bike.ownerId, bikeName: bike.name, branch, master, masterId: me?.id ?? masters.find((x) => x.name === master.trim())?.id, parts, services, payer, paidNow: payer === 'renter' ? paidNum : 0, paidMethod: method, note });
      onDone(r);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(
        m.includes('admin_bike_repair_add') || m.includes('bike_repairs')
          ? 'SQL иштетиле элек (044_admin_roles.sql).'
          : m.includes('no active renter')
            ? 'Бул велосипед азыр ижарада эмес — «Ижарага берген төлөйт» тандаңыз.'
            : m.includes('repair admin only')
              ? 'Ремонтту точка, ижара админи же башкы админ гана жаза алат.'
              : m.includes('renter has no account')
                ? 'Кардардын аккаунту жок — карызга жазууга болбойт, акчаны толук алыңыз.'
                : m,
      );
    }
    setBusy(false);
  };

  const lineRow = (list: RepairLine[], set: (l: RepairLine[]) => void, i: number, withQty: boolean) => {
    const l = list[i];
    return (
      <View key={i} style={styles.line}>
        <TextInput style={[styles.in, { flex: 1, minWidth: 0 }]} value={l.name} onChangeText={(v) => setLine(list, set, i, { name: v })} placeholder="Аталышы" placeholderTextColor={colors.muted} />
        {withQty && (
          <TextInput style={[styles.in, { width: 44, paddingHorizontal: 4, textAlign: 'center' }]} value={String(l.qty ?? 1)} onChangeText={(v) => setLine(list, set, i, { qty: Math.max(1, Number(v.replace(/\D/g, '')) || 1) })} keyboardType="number-pad" />
        )}
        <TextInput style={[styles.in, { width: 76, textAlign: 'right' }]} value={l.price ? String(l.price) : ''} onChangeText={(v) => setLine(list, set, i, { price: Number(v.replace(/\D/g, '')) || 0 })} placeholder="сом" placeholderTextColor={colors.muted} keyboardType="number-pad" />
        <Pressable onPress={() => set(list.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel="Өчүрүү">
          <MaterialCommunityIcons name="close-circle" size={22} color={colors.danger} />
        </Pressable>
      </View>
    );
  };

  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.h}>🔧 Ремонт · {bike.name}</Text>

      <Text style={styles.label}>Точка *</Text>
      {role === 'branch' ? (
        <Text style={styles.fixed}>📍 {myBranch || '— (админдер барагында точка коюлган жок)'}</Text>
      ) : (
        <View style={styles.chips}>
          {branches.map((b) => (
            <Chip key={b.name} label={b.name} active={branch === b.name} onPress={() => setBranch(b.name)} />
          ))}
        </View>
      )}

      <Text style={styles.label}>Ким оңдоду (мастер) *</Text>
      {me ? (
        <Text style={styles.fixed}>👨‍🔧 {me.name}</Text>
      ) : (
        <>
      {branchMasters.length > 0 && (
        <View style={styles.chips}>
          {branchMasters.map((m) => (
            <Chip key={m.id} label={m.name} active={master === m.name} onPress={() => setMaster(m.name)} />
          ))}
        </View>
      )}
      <TextInput style={styles.in} value={master} onChangeText={setMaster} placeholder="Мастердин аты" placeholderTextColor={colors.muted} />
        </>
      )}

      <Text style={styles.label}>🔩 Коюлган запчасттар</Text>
      <TextInput style={styles.in} value={q} onChangeText={setQ} placeholder="Каталогдон издөө: камера, тормоз, контроллер…" placeholderTextColor={colors.muted} />
      {found.length > 0 && (
        <View style={styles.chips}>
          {found.map((p) => (
            <Chip
              key={p.id}
              label={`${p.name} · ${fmtSom(p.price)}`}
              onPress={() => {
                setParts([...parts, { name: p.name, price: p.price, qty: 1 }]);
                setQ('');
              }}
            />
          ))}
        </View>
      )}
      {parts.length > 0 && <Text style={styles.small}>Аталышы · саны · баасы (бирөөнүкү)</Text>}
      {parts.map((_, i) => lineRow(parts, setParts, i, true))}
      <Pressable onPress={() => setParts([...parts, { name: '', price: 0, qty: 1 }])} style={styles.add}>
        <MaterialCommunityIcons name="plus" size={18} color={colors.primary} />
        <Text style={styles.addText}>Запчасть кошуу</Text>
      </Pressable>

      <Text style={styles.label}>🛠 Кызмат (услуга)</Text>
      <View style={styles.chips}>
        {catalogServices.map((s) => (
          <Chip key={s.id} label={`${s.title}${priceNum(s.price) ? ' · ' + fmtSom(priceNum(s.price)) : ''}`} onPress={() => setServices([...services, { name: s.title, price: priceNum(s.price) }])} />
        ))}
      </View>
      {services.map((_, i) => lineRow(services, setServices, i, false))}
      <Pressable onPress={() => setServices([...services, { name: '', price: 0 }])} style={styles.add}>
        <MaterialCommunityIcons name="plus" size={18} color={colors.primary} />
        <Text style={styles.addText}>Кызмат кошуу</Text>
      </Pressable>

      <View style={styles.totalBox}>
        <Text style={styles.small}>
          Запчасть: {fmtSom(parts.reduce((s, l) => s + lineSum(l), 0))} · Кызмат: {fmtSom(services.reduce((s, l) => s + Math.max(0, l.price), 0))}
        </Text>
        <Text style={styles.total}>Жалпы: {fmtSom(total)}</Text>
      </View>

      <Text style={styles.label}>Ким төлөйт? *</Text>
      <View style={styles.chips}>
        <Chip label={rent ? `Ижара алуучу (${rent.name})` : 'Ижара алуучу — азыр ижарада эмес'} active={payer === 'renter'} onPress={() => rent && (setPayer('renter'), !paid && setPaid(String(total)))} />
        <Chip label={bike.listingId ? `Ижарага берген өнөктөш${bike.ownerName ? ` (${bike.ownerName})` : ''}` : 'Ижарага берген (Jorgo)'} active={payer === 'owner'} onPress={() => setPayer('owner')} />
      </View>
      {payer === 'owner' &&
        (bike.listingId ? (
          <Text style={[styles.small, { fontWeight: '800', color: colors.danger }]}>
            {fmtSom(total)} өнөктөштүн кирешесинен кармалат: ага которула турган суммадан кемийт, өнөктөшкө билдирме барат. Кардарга эч нерсе жазылбайт.
          </Text>
        ) : (
          <Text style={styles.small}>Кардарга эч нерсе жазылбайт. Чыгым ремонт эсебинде «ижарага берген» болуп сакталат.</Text>
        ))}
      {payer === 'renter' && rent && (
        <View style={styles.payBox}>
          <Text style={styles.small}>Кардардын балансы азыр: {balance == null ? '…' : fmtSom(balance)}</Text>
          <Field label="Азыр канча төлөдү, сом (0 — баары карызга)" value={paid} onChangeText={(v) => setPaid(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="0" />
          {paidNum > 0 && (
            <View style={styles.chips}>
              {REPAIR_PAY_METHODS.map((m) => (
                <Chip key={m.id} label={m.label} active={method === m.id} onPress={() => setMethod(m.id)} />
              ))}
            </View>
          )}
          <Text style={{ fontWeight: '900', color: debt > 0 ? colors.danger : colors.success }}>
            {debt > 0 ? `Карызга жазылат: ${fmtSom(debt)}` : 'Толук төлөндү'}
            {balance != null ? ` · Кийинки баланс: ${fmtSom(balance - debt)}` : ''}
          </Text>
        </View>
      )}

      <Field label="Эскертүү" value={note} onChangeText={setNote} placeholder="Эмне бузулган, эмне үчүн" multiline />

      {missing.length > 0 && <Text style={styles.warn}>Толтуруңуз: {missing.join(', ')}</Text>}
      {err && <Text style={styles.warn}>{err}</Text>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Жокко чыгаруу" variant="outline" onPress={onCancel} style={{ flex: 1 }} />
        <Button title="Ремонтту сактоо" icon="content-save" disabled={busy || missing.length > 0} onPress={save} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

// Тарыхтагы бир ремонт
export function BikeRepairView({ r, showBike }: { r: BikeRepair; showBike?: boolean }) {
  const d = new Date(r.createdAt);
  const when = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return (
    <View style={styles.rep}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ fontWeight: '800', color: colors.text, flex: 1 }}>
          🔧 {showBike ? `${r.bikeName} · ` : ''}
          {when}
        </Text>
        <Text style={{ fontWeight: '900', color: colors.text }}>{fmtSom(r.total)}</Text>
      </View>
      <Text style={styles.small}>
        📍 {r.branch} · 👨‍🔧 {r.master}
      </Text>
      {r.parts.length > 0 && <Text style={styles.small}>🔩 {r.parts.map((p) => `${p.name}${(p.qty ?? 1) > 1 ? ` ×${p.qty}` : ''} — ${fmtSom(lineSum(p))}`).join('; ')}</Text>}
      {r.services.length > 0 && <Text style={styles.small}>🛠 {r.services.map((s) => `${s.name} — ${fmtSom(s.price)}`).join('; ')}</Text>}
      {r.payer === 'owner' ? (
        <Text style={[styles.small, { fontWeight: '700' }]}>{r.listingId ? `💼 Өнөктөштүн кирешесинен кармалды: ${fmtSom(r.deducted || r.total)}` : '💼 Ижарага берген (Jorgo) төлөйт'}</Text>
      ) : (
        <Text style={[styles.small, { fontWeight: '700' }]}>
          👤 Ижара алуучу: {r.renterName || '—'} · төлөдү {fmtSom(r.paidNow)}
          {r.paidMethod ? ` (${payMethodLabel(r.paidMethod)})` : ''}
          {r.debtAdded > 0 ? <Text style={{ color: colors.danger }}>{` · карызга: ${fmtSom(r.debtAdded)}`}</Text> : null}
        </Text>
      )}
      {!!r.note && <Text style={styles.small}>📝 {r.note}</Text>}
      {!!r.staff && <Text style={[styles.small, { color: colors.muted }]}>Жазган: {r.staff}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 17, fontWeight: '900', color: colors.text },
  label: { fontSize: 13, fontWeight: '800', color: colors.text, marginTop: 4 },
  small: { fontSize: 13, color: colors.text, lineHeight: 18 },
  fixed: { fontSize: 15, fontWeight: '800', color: colors.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  in: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 9, fontSize: 15, color: colors.text, backgroundColor: '#fff' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 },
  addText: { color: colors.primary, fontWeight: '800' },
  totalBox: { backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12, gap: 4 },
  total: { fontSize: 20, fontWeight: '900', color: colors.primary },
  payBox: { backgroundColor: '#FFF7ED', borderRadius: radius.md, padding: 12, gap: 8 },
  warn: { color: colors.danger, fontWeight: '700' },
  rep: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, gap: 3 },
});
