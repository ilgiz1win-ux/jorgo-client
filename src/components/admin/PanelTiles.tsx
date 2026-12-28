import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { Tile } from './sections';
import { useAdminBadges } from './useAdminBadges';

// Башкы админ үчүн: «Дүкөн панели» ↔ «Ижара панели» которгуч. Ижара же дүкөн админине көрүнбөйт.
export function PanelSwitch({ current }: { current: 'shop' | 'rent' }) {
  const { role } = useAdminAuth();
  if (role !== 'all') return null;
  const item = (key: 'shop' | 'rent', label: string, icon: 'store' | 'bicycle-electric', href: '/admin' | '/admin/ijara') => {
    const on = current === key;
    return (
      <Pressable
        onPress={() => {
          if (on) return;
          if (router.canDismiss()) router.dismissAll();
          if (href !== '/admin') router.push(href);
        }}
        style={[styles.sw, on && styles.swOn]}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
      >
        <MaterialCommunityIcons name={icon} size={20} color={on ? '#fff' : colors.text} />
        <Text style={[styles.swText, on && { color: '#fff' }]}>{label}</Text>
      </Pressable>
    );
  };
  return (
    <View style={styles.swWrap}>
      {item('shop', 'Дүкөн панели', 'store', '/admin')}
      {item('rent', 'Ижара панели', 'bicycle-electric', '/admin/ijara')}
    </View>
  );
}

// Бөлүмдөрдүн плиткалары (телефондо; ноутбукта сол жактагы меню)
export function TileGrid({ tiles }: { tiles: Tile[] }) {
  const { unread, chatUnread, newRepairs } = useAdminBadges();
  const badge = (href: Tile['href']) => (href === '/admin/chats' ? chatUnread : href === '/admin/repairs' ? newRepairs : href === '/admin/notifications' ? unread : 0);
  return (
    <View style={styles.tiles}>
      {tiles.map((t) => {
        const n = badge(t.href);
        return (
          <Pressable key={t.href} style={[styles.tile, { backgroundColor: t.color }]} onPress={() => router.push(t.href)}>
            <MaterialCommunityIcons name={t.icon} size={26} color="#fff" />
            <Text style={styles.tileTitle}>{t.title}</Text>
            <Text style={styles.tileText} numberOfLines={2}>
              {t.text}
            </Text>
            {n > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{n > 99 ? '99+' : n}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  swWrap: { flexDirection: 'row', gap: 8, backgroundColor: colors.card, borderRadius: radius.lg, padding: 6, borderWidth: 1, borderColor: colors.border },
  sw: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: radius.md },
  swOn: { backgroundColor: colors.primary },
  swText: { fontSize: 15, fontWeight: '800', color: colors.text },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexBasis: '47%', flexGrow: 1, borderRadius: radius.lg, padding: 14, gap: 4 },
  tileTitle: { color: '#fff', fontSize: 16, fontWeight: '800', marginTop: 4 },
  tileText: { color: 'rgba(255,255,255,0.9)', fontSize: 12 },
  badge: { position: 'absolute', top: 10, right: 10, minWidth: 24, height: 24, borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { color: '#D97706', fontWeight: '900', fontSize: 12 },
});
