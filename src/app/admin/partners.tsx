import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { PartnerPlanSettings } from '../../components/admin/PartnerPlanSettings';
import { Card } from '../../components/ui';
import { colors, radius } from '../../config/theme';
import { fetchPartners, getCommission, partnerDue, PartnerRow, saveCommission } from '../../lib/partnerEarnings';
import { fmtSom } from '../../lib/wallet';

// Админ: ижарага берүүчүлөр — канча тапты, канча төлөндү, канча калды
export default function AdminPartners() {
  const [list, setList] = useState<PartnerRow[] | null>(null);
  const [pct, setPct] = useState('');
  const [saved, setSaved] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    fetchPartners()
      .then(setList)
      .catch((e) => {
        setList([]);
        const m = e instanceof Error ? e.message : String(e);
        setMsg(/admin_partners|function/.test(m) ? 'SQL 041 иштетиле элек — 041_partner_earnings.sql иштетиңиз.' : m);
      });
    getCommission().then((v) => {
      setPct(String(v));
      setSaved(String(v));
    });
  }, []);
  useFocusEffect(load);

  const due = (list ?? []).reduce((s, p) => s + Math.max(0, partnerDue(p)), 0);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
      <Card style={{ gap: 10 }}>
        <Text style={styles.h}>Jorgo'нун үлүшү</Text>
        <Text style={styles.sub}>Ар бир ижара күнүнөн Jorgo алат. Калганы ижарага берүүчүгө тиешелүү. Өзгөртсөңүз — жаңы күндөргө колдонулат.</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TextInput value={pct} onChangeText={(v) => setPct(v.replace(/\D/g, '').slice(0, 3))} keyboardType="number-pad" style={styles.input} accessibilityLabel="Jorgo'нун үлүшү, %" />
          <Text style={{ fontWeight: '900', fontSize: 16, color: colors.text }}>%</Text>
          {pct !== saved && (
            <Pressable
              style={styles.btn}
              onPress={async () => {
                try {
                  await saveCommission(parseInt(pct, 10) || 0);
                  setSaved(pct);
                  setMsg('Сакталды ✅');
                } catch (e) {
                  setMsg(e instanceof Error ? e.message : 'Ката');
                }
              }}
              accessibilityRole="button"
            >
              <Text style={{ color: '#fff', fontWeight: '800' }}>Сактоо</Text>
            </Pressable>
          )}
        </View>
        {!!msg && <Text style={{ color: msg.includes('✅') ? colors.success : colors.danger, fontWeight: '700' }}>{msg}</Text>}
      </Card>
      <PartnerPlanSettings />

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderWidth: 1 }}>
        <MaterialCommunityIcons name="cash-clock" size={28} color="#B45309" />
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#92400E', fontWeight: '700' }}>Партнерлорго төлөнө элек</Text>
          <Text style={{ color: '#B45309', fontWeight: '900', fontSize: 20 }}>{fmtSom(due)}</Text>
        </View>
      </Card>

      {list === null ? (
        <ActivityIndicator color={colors.primary} />
      ) : list.length === 0 ? (
        <Text style={{ color: colors.muted, textAlign: 'center' }}>Азырынча ижарага берүүчү жок.</Text>
      ) : (
        list
          .sort((a, b) => partnerDue(b) - partnerDue(a))
          .map((p) => {
            const d = partnerDue(p);
            return (
              <Pressable key={p.ownerId} onPress={() => router.push({ pathname: '/admin/partner/[id]', params: { id: p.ownerId } })} accessibilityRole="button">
                <Card style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <MaterialCommunityIcons name="handshake" size={22} color={colors.primary} />
                    <Text style={{ flex: 1, fontWeight: '900', fontSize: 15, color: colors.text }}>{p.name || p.phone || 'Партнер'}</Text>
                    <MaterialCommunityIcons name="chevron-right" size={22} color={colors.muted} />
                  </View>
                  <Text style={styles.sub}>
                    {p.phone} · {p.bikes} велосипед · ижарада {p.renting}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Mini k="Ушул жума" v={fmtSom(p.weekNet)} />
                    <Mini k="Тиешелүү" v={fmtSom(p.totalNet)} />
                    <Mini k="Төлөндү" v={fmtSom(p.totalPaid)} />
                    {p.totalDeducted > 0 && <Mini k="Ремонтко кармалды" v={fmtSom(p.totalDeducted)} />}
                    <Mini k="Калды" v={fmtSom(d)} color={d > 0 ? '#B45309' : colors.success} />
                  </View>
                </Card>
              </Pressable>
            );
          })
      )}
    </ScrollView>
  );
}

function Mini({ k, v, color = colors.text }: { k: string; v: string; color?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={{ color: colors.muted, fontSize: 11.5 }}>{k}</Text>
      <Text style={{ color, fontWeight: '900' }}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 16, fontWeight: '900', color: colors.text },
  sub: { color: colors.muted, fontSize: 13 },
  input: { width: 80, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 8, fontSize: 16, color: colors.text, backgroundColor: '#fff' },
  btn: { backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10 },
});
