import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius } from '../../config/theme';
import { useContent } from '../../context/ContentContext';
import { useT } from '../../i18n';
import { fetchListings, Listing } from '../../lib/listings';

// Партнерлордун ижара жарыялары Jorgo'нун велосипеддери менен бир тизмеде көрүнөт (өзүнчө бөлүм жок).
// Админ «Партнерлордун ижарасы» бөлүмүн өчүрсө — алар да, «ижарага берем» баскычы да жашырылат.
export function usePartnerRentals(): Listing[] {
  const { sections } = useContent();
  const on = sections.partnerRent.enabled;
  const [items, setItems] = useState<Listing[]>([]);
  useFocusEffect(
    useCallback(() => {
      if (!on) return setItems([]);
      fetchListings('rent')
        .then((l) => setItems(l.filter((x) => x.status === 'active')))
        .catch(() => setItems([]));
    }, [on]),
  );
  return on ? items : [];
}

export function PartnerGiveButton() {
  const { t } = useT();
  const { sections } = useContent();
  if (!sections.partnerRent.enabled) return null;
  return (
    <Pressable style={styles.give} onPress={() => router.push({ pathname: '/sell/new', params: { kind: 'rent' } })} accessibilityRole="button">
      <View style={styles.giveIcon}>
        <MaterialCommunityIcons name="handshake" size={24} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.giveTitle}>{t('pr.give').replace('＋ ', '')}</Text>
        <Text style={styles.giveSub}>{t('pr.giveSub')}</Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={26} color="#fff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  giveIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,.18)', alignItems: 'center', justifyContent: 'center' },
  give: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#0F766E', borderRadius: radius.lg, padding: 14 },
  giveTitle: { color: '#fff', fontSize: 16, fontWeight: '900' },
  giveSub: { color: '#CCFBF1', fontSize: 12.5, marginTop: 2 },
});
