import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { TKey, useT } from '../../i18n';
import { docUrl } from '../../lib/account';
import { partnerDue, PartnerReport, PeriodStat } from '../../lib/partnerEarnings';
import { fmtSom } from '../../lib/wallet';
import { DocImage } from '../account/DocImage';
import { Card } from '../ui';

const d2 = (iso: string) => new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
const weekLabel = (start: string) => {
  const s = new Date(start + 'T00:00:00');
  const e = new Date(s.getTime() + 6 * 864e5);
  return `${d2(start)}–${e.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })}`;
};

// Партнердун эсеби: партнерге өзүнө жана админге бирдей көрүнөт
export function PartnerReportView({ r }: { r: PartnerReport }) {
  const { t, lang } = useT();
  const [zoom, setZoom] = useState<string | null>(null);
  const due = partnerDue(r);
  const monthName = (start: string) => `${new Date(start + 'T00:00:00').toLocaleDateString(lang === 'en' ? 'en-US' : 'ru-RU', { month: 'long' })} ${start.slice(0, 4)}`;

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Stat label={t('pe.earned')} value={fmtSom(r.totalNet)} color={colors.primary} />
        <Stat label={t('pe.paid')} value={fmtSom(r.totalPaid)} color="#2563EB" />
        {r.totalDeducted > 0 && <Stat label={t('pe.deducted')} value={fmtSom(r.totalDeducted)} color={colors.danger} />}
        <Stat label={t('pe.due')} value={fmtSom(due)} color={due > 0 ? '#B45309' : colors.success} />
      </View>
      <Text style={styles.muted}>{t('pe.how', { p: String(r.commission) })}</Text>

      <Card style={{ gap: 10 }}>
        <Text style={styles.h}>🚲 {t('pe.bikes')}</Text>
        {r.bikes.length === 0 && <Text style={styles.muted}>{t('pe.none')}</Text>}
        {r.bikes.map((b) => (
          <View key={b.listingId} style={styles.bike}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, fontWeight: '900', color: colors.text, fontSize: 15 }}>{b.title}</Text>
              <Text style={[styles.badge, { backgroundColor: b.renting ? '#DCFCE7' : colors.bg, color: b.renting ? '#166534' : colors.muted }]}>{b.renting ? t('pe.renting') : t('pe.free')}</Text>
            </View>
            <View style={styles.grid}>
              <Cell k={t('pe.thisMonth')} v={`${b.monthDays} ${t('pe.days')}`} sub={fmtSom(b.monthNet)} />
              <Cell k={t('pe.allTime')} v={`${b.days} ${t('pe.days')}`} sub={fmtSom(b.net)} />
              <Cell k={t('pe.gross')} v={fmtSom(b.gross)} sub={t('pe.beforeShare')} />
            </View>
          </View>
        ))}
      </Card>

      <Card style={{ gap: 6 }}>
        <Text style={styles.h}>📅 {t('pe.weeks')}</Text>
        <PeriodTable rows={r.weeks} label={(p) => weekLabel(p.start)} empty={t('pe.none')} t={t} />
      </Card>

      <Card style={{ gap: 6 }}>
        <Text style={styles.h}>🗓 {t('pe.months')}</Text>
        <PeriodTable rows={r.months} label={(p) => monthName(p.start)} empty={t('pe.none')} t={t} />
      </Card>

      {r.deductions.length > 0 && (
        <Card style={{ gap: 8 }}>
          <Text style={styles.h}>{t('pe.repairs')}</Text>
          {r.deductions.map((d) => (
            <View key={d.id} style={{ gap: 2, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ flex: 1, fontWeight: '800', color: colors.text }}>{d.note}</Text>
                <Text style={{ fontWeight: '900', color: colors.danger }}>−{fmtSom(d.amount)}</Text>
              </View>
              <Text style={styles.muted}>
                {new Date(d.createdAt).toLocaleDateString('ru-RU')}
                {d.master ? ` · 👨‍🔧 ${d.master}` : ''}
              </Text>
              {!!d.parts?.length && <Text style={styles.muted}>🔩 {d.parts.map((x) => `${x.name}${(x.qty ?? 1) > 1 ? ` ×${x.qty}` : ''} — ${fmtSom(x.price * (x.qty ?? 1))}`).join('; ')}</Text>}
              {!!d.services?.length && <Text style={styles.muted}>🛠 {d.services.map((x) => `${x.name} — ${fmtSom(x.price)}`).join('; ')}</Text>}
            </View>
          ))}
        </Card>
      )}

      <Card style={{ gap: 10 }}>
        <Text style={styles.h}>💸 {t('pe.payouts')}</Text>
        {r.payouts.length === 0 && <Text style={styles.muted}>{t('pe.noPayouts')}</Text>}
        {r.payouts.map((p) => (
          <Pressable key={p.id} style={styles.pay} disabled={!p.screenshot} onPress={() => setZoom(p.screenshot!)} accessibilityRole="button" accessibilityLabel={t('pe.screenshot')}>
            {p.screenshot ? (
              <DocImage path={p.screenshot} style={styles.shot} />
            ) : (
              <View style={[styles.shot, { alignItems: 'center', justifyContent: 'center' }]}>
                <MaterialCommunityIcons name="cash-check" size={28} color={colors.muted} />
              </View>
            )}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 17, fontWeight: '900', color: colors.success }}>+{fmtSom(p.amount)}</Text>
              <Text style={styles.muted}>
                {new Date(p.createdAt).toLocaleDateString('ru-RU')}
                {p.periodFrom ? ` · ${t('pe.for')} ${d2(p.periodFrom)}–${d2(p.periodTo ?? p.periodFrom)}` : ''}
              </Text>
              {!!p.bank && (
                <Text style={{ color: colors.text, fontWeight: '700' }}>
                  🏦 {p.bank}
                  {p.account ? ` · ${p.account}` : ''}
                </Text>
              )}
              {!!p.note && <Text style={{ color: colors.text }}>{p.note}</Text>}
              {!!p.screenshot && <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12.5 }}>🔍 {t('pe.screenshot')}</Text>}
            </View>
          </Pressable>
        ))}
      </Card>

      <Modal visible={!!zoom} transparent animationType="fade" onRequestClose={() => setZoom(null)}>
        <Pressable style={styles.zoomBg} onPress={() => setZoom(null)}>
          {!!zoom && <ZoomImage path={zoom} />}
          <Text style={{ color: '#fff', marginTop: 12 }}>✕</Text>
        </Pressable>
      </Modal>
    </View>
  );
}

function ZoomImage({ path }: { path: string }) {
  const [uri, setUri] = useState<string | null>(null);
  if (!uri) docUrl(path).then((u) => setUri(u)).catch(() => {});
  if (!uri) return null;
  return (
    <Pressable onLongPress={() => Linking.openURL(uri).catch(() => {})}>
      <Image source={{ uri }} style={{ width: 340, height: 560, maxWidth: '92%' }} resizeMode="contain" />
    </Pressable>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={[styles.stat, { borderColor: color }]}>
      <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700' }}>{label}</Text>
      <Text style={{ color, fontSize: 16, fontWeight: '900' }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}
function Cell({ k, v, sub }: { k: string; v: string; sub: string }) {
  return (
    <View style={{ flex: 1, gap: 1 }}>
      <Text style={{ color: colors.muted, fontSize: 11.5 }}>{k}</Text>
      <Text style={{ color: colors.text, fontWeight: '800' }}>{v}</Text>
      <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12.5 }}>{sub}</Text>
    </View>
  );
}
function PeriodTable({ rows, label, empty, t }: { rows: PeriodStat[]; label: (p: PeriodStat) => string; empty: string; t: (k: TKey) => string }) {
  if (!rows.length) return <Text style={styles.muted}>{empty}</Text>;
  return (
    <View>
      <View style={[styles.tr, { borderTopWidth: 0 }]}>
        <Text style={[styles.th, { flex: 1.6 }]}>{t('pe.period')}</Text>
        <Text style={styles.th}>{t('pe.daysCol')}</Text>
        <Text style={styles.th}>{t('pe.gross')}</Text>
        <Text style={styles.th}>Jorgo</Text>
        <Text style={[styles.th, { color: colors.primary }]}>{t('pe.yours')}</Text>
      </View>
      {rows.map((p) => (
        <View key={p.start} style={styles.tr}>
          <Text style={[styles.td, { flex: 1.6, fontWeight: '700' }]}>{label(p)}</Text>
          <Text style={styles.td}>{p.days}</Text>
          <Text style={styles.td}>{p.gross.toLocaleString('ru-RU')}</Text>
          <Text style={[styles.td, { color: colors.muted }]}>{p.commission.toLocaleString('ru-RU')}</Text>
          <Text style={[styles.td, { color: colors.primary, fontWeight: '900' }]}>{p.net.toLocaleString('ru-RU')}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 16, fontWeight: '900', color: colors.text },
  muted: { color: colors.muted, fontSize: 12.5, lineHeight: 18 },
  stat: { flexGrow: 1, flexBasis: '30%', minWidth: 120, backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1.5, padding: 10, gap: 2 },
  bike: { gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  badge: { fontSize: 11.5, fontWeight: '800', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  grid: { flexDirection: 'row', gap: 8 },
  tr: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 8, gap: 4 },
  th: { flex: 1, fontSize: 11, fontWeight: '800', color: colors.muted, textAlign: 'right' },
  td: { flex: 1, fontSize: 13, color: colors.text, textAlign: 'right' },
  pay: { flexDirection: 'row', gap: 10, alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  shot: { width: 64, height: 86, borderRadius: 10, backgroundColor: colors.bg, overflow: 'hidden' },
  zoomBg: { flex: 1, backgroundColor: 'rgba(0,0,0,.85)', alignItems: 'center', justifyContent: 'center' },
});
