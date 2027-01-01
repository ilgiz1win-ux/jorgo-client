import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../config/theme';
import { getPlanCfg, PlanCfg, savePlanCfg } from '../../lib/partnerPlans';
import { Button, Card, Field } from '../ui';

// Админ: партнерлордун тарифи — канча велосипед акысыз, кошумча ар бир велосипедге айлык / жылдык акы
export function PartnerPlanSettings() {
  const [c, setC] = useState<Record<keyof PlanCfg, string> | null>(null);
  const [saved, setSaved] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    getPlanCfg().then((v) => {
      const s = { freeBikes: String(v.freeBikes), monthPrice: String(v.monthPrice), yearPrice: String(v.yearPrice) };
      setC(s);
      setSaved(JSON.stringify(s));
    });
  }, []);
  if (!c) return null;
  const set = (k: keyof PlanCfg) => (v: string) => {
    setC({ ...c, [k]: v.replace(/\D/g, '').slice(0, 6) });
    setMsg(null);
  };
  const n = (k: keyof PlanCfg) => parseInt(c[k], 10) || 0;
  return (
    <Card style={{ gap: 10 }}>
      <Text style={styles.h}>🚲 Партнерлордун тарифи</Text>
      <Text style={styles.sub}>Ар бир партнер ушунча велосипедди акысыз кошот. Андан ашыгы үчүн ар бир кошумча велосипедге акы төлөйт (Jorgo балансынан). Мөөнөтү бүтсө, ашыкча бош велосипеддер жашырылат.</Text>
      <View style={styles.row}>
        <Field label="Акысыз велосипед" value={c.freeBikes} onChangeText={set('freeBikes')} keyboardType="number-pad" style={{ flex: 1 }} />
        <Field label="1 велосипед · айына, сом" value={c.monthPrice} onChangeText={set('monthPrice')} keyboardType="number-pad" style={{ flex: 1 }} />
        <Field label="1 велосипед · жылына, сом" value={c.yearPrice} onChangeText={set('yearPrice')} keyboardType="number-pad" style={{ flex: 1 }} />
      </View>
      <Text style={styles.sub}>
        Мисалы, 15 велосипед: {n('freeBikes')} акысыз + {Math.max(0, 15 - n('freeBikes'))} × {n('monthPrice')} = {Math.max(0, 15 - n('freeBikes')) * n('monthPrice')} сом/ай же {Math.max(0, 15 - n('freeBikes')) * n('yearPrice')} сом/жыл
      </Text>
      {JSON.stringify(c) !== saved && (
        <Button
          title="Сактоо"
          icon="content-save"
          onPress={async () => {
            try {
              await savePlanCfg({ freeBikes: n('freeBikes'), monthPrice: n('monthPrice'), yearPrice: n('yearPrice') });
              setSaved(JSON.stringify(c));
              setMsg('Сакталды ✅');
            } catch (e) {
              setMsg(e instanceof Error ? e.message : 'Ката');
            }
          }}
        />
      )}
      {!!msg && <Text style={{ color: msg.includes('✅') ? colors.success : colors.danger, fontWeight: '700' }}>{msg}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 16, fontWeight: '900', color: colors.text },
  sub: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
