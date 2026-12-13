import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../config/theme';
import { useT } from '../../i18n';
import { CITIES } from '../../lib/listings';
import { Chip, Field } from '../ui';

// Жарыянын шаары: тизмеден тандайт же «Башка шаар» деп өзү жазат
export function CityPicker({ value, onChange, rent = false }: { value: string; onChange: (v: string) => void; rent?: boolean }) {
  const { t } = useT();
  const inList = (CITIES as readonly string[]).includes(value);
  const [other, setOther] = useState(!inList && !!value);
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.h}>📍 {rent ? t('ct.hintRent') : t('ct.hint')}</Text>
      <View style={styles.wrap}>
        {CITIES.map((c) => (
          <Chip
            key={c}
            label={c}
            active={!other && value === c}
            onPress={() => {
              setOther(false);
              onChange(c);
            }}
          />
        ))}
        <Chip
          label={t('ct.other')}
          active={other}
          onPress={() => {
            setOther(true);
            if (inList) onChange('');
          }}
        />
      </View>
      {other && <Field label={t('ct.otherLabel')} value={value} onChangeText={onChange} placeholder={t('ct.otherPh')} maxLength={40} />}
    </View>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 15, fontWeight: '800', color: colors.text },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
