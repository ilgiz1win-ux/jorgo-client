import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AdminPushCard } from '../../components/admin/AdminPushCard';
import { PanelSwitch, TileGrid } from '../../components/admin/PanelTiles';
import { COMMON_SECTIONS, RENT_SECTIONS } from '../../components/admin/sections';
import { useWide } from '../../components/admin/useWide';
import { isRemote } from '../../config/backend';
import { colors } from '../../config/theme';
import { useAdminAuth } from '../../context/AdminAuthContext';

// Ижара панели — дүкөндөн өзүнчө. Ижара админи ушул жерге гана кирет.
export default function RentPanel() {
  const { logout, role, email } = useAdminAuth();
  const wide = useWide();
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={logout} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <MaterialCommunityIcons name="logout" size={20} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '600' }}>Чыгуу</Text>
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: 60 }, wide && { padding: 24, width: '100%', maxWidth: 1100, alignSelf: 'center' }]}>
        <PanelSwitch current="rent" />
        <View style={styles.head}>
          <MaterialCommunityIcons name="bicycle-electric" size={30} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Ижара панели</Text>
            <Text style={styles.sub}>
              {role === 'rent' ? 'Сиз ижара админисиз' : 'Башкы админ'}
              {email ? ` · ${email}` : ''}
            </Text>
          </View>
        </View>
        {isRemote && <AdminPushCard />}
        <Text style={styles.group}>🚲 ИЖАРА</Text>
        <TileGrid tiles={RENT_SECTIONS} />
        {role === 'all' && <TileGrid tiles={COMMON_SECTIONS} />}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 22, fontWeight: '900', color: colors.text },
  sub: { fontSize: 13, color: colors.muted },
  group: { fontSize: 13, fontWeight: '900', color: colors.muted, letterSpacing: 1, marginTop: 4 },
});
