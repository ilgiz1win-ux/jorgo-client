import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../config/theme';
import { fetchTicket, isOpenTicket, myTicketId, Ticket } from '../lib/queue';

// Башкы бет: кезек алуу же алган номериңиз (жаңыланып турат)
export function QueueHomeCard() {
  const [t, setT] = useState<Ticket | null>(null);
  useFocusEffect(
    useCallback(() => {
      let on = true;
      const load = async () => {
        const id = await myTicketId();
        const x = id ? await fetchTicket(id).catch(() => null) : null;
        if (on) setT(x && isOpenTicket(x.status) ? x : null);
      };
      load();
      const i = setInterval(load, 15000);
      return () => {
        on = false;
        clearInterval(i);
      };
    }, []),
  );
  const called = t?.status === 'called' || t?.status === 'serving' || t?.status === 'hold' || t?.status === 'ready';
  return (
    <Pressable onPress={() => router.push('/queue')} style={[styles.card, t && styles.active, called && styles.called]} accessibilityRole="button">
      <MaterialCommunityIcons name="ticket-confirmation" size={30} color={called ? colors.success : colors.primary} />
      <View style={{ flex: 1 }}>
        {t ? (
          <>
            <Text style={styles.h}>
              Номериңиз: <Text style={{ color: called ? colors.success : colors.primary }}>{t.number}</Text>
            </Text>
            <Text style={styles.sub}>{t.status === 'ready' ? (t.fee ? `✅ Даяр · сактоо акысы ${t.fee} сом` : '✅ Велосипедиңиз даяр — алып кетиңиз') : t.status === 'hold' ? `⏸ Мастер ${t.masterName} жообуңузду күтүп жатат` : t.status === 'serving' ? `🔧 Ишиңиз жасалып жатат${t.masterName ? ` · ${t.masterName}` : ''}` : called ? `🔔 Кезегиңиз келди${t.masterName ? ` · ${t.masterName}` : ''}` : t.ahead === 0 ? 'Сиз кийинкисиз' : `Алдыңызда ${t.ahead} адам · ${t.branch}`}</Text>
          </>
        ) : (
          <>
            <Text style={styles.h}>🎫 Точкада кезек алуу</Text>
            <Text style={styles.sub}>Номер алып, кезегиңизди телефондон көзөмөлдөңүз</Text>
          </>
        )}
      </View>
      <MaterialCommunityIcons name="chevron-right" size={24} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, borderWidth: 1, borderColor: colors.border },
  active: { borderWidth: 2, borderColor: colors.primary },
  called: { borderColor: colors.success, backgroundColor: '#DCFCE7' },
  h: { fontWeight: '900', color: colors.text, fontSize: 16 },
  sub: { color: colors.muted, fontSize: 13, marginTop: 2 },
});
