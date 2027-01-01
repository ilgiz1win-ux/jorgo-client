import { useMemo, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { SHOP } from '../../config/shop';
import { useContent } from '../../context/ContentContext';
import { Card } from '../ui';

const SITE = 'https://ilgiz1win-ux.github.io/jorgo-client';
// Админ панель /panel/ астында турат — кардардын сайты андан бир деңгээл жогору
const siteBase = () => (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.pathname.includes('/panel') ? window.location.origin + window.location.pathname.split('/panel')[0] : SITE);

// Админ: ар бир точкадагы телевизор / планшет үчүн экрандын шилтемеси
export function ScreenLinks() {
  const { masters } = useContent();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const branches = useMemo(() => [...new Set([...SHOP.branches, ...masters.map((m) => m.branch).filter(Boolean)])], [masters]);
  const link = (b: string) => `${siteBase()}/screen?branch=${encodeURIComponent(b)}`;
  const kiosk = (b: string) => `${siteBase()}/queue?kiosk=1&branch=${encodeURIComponent(b)}`;
  const copy = (u: string) => {
    if (Platform.OS === 'web' && navigator.clipboard) navigator.clipboard.writeText(u).then(() => setCopied(u)).catch(() => {});
  };
  return (
    <Card style={{ gap: 8 }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button">
        <Text style={styles.h}>📺 Точкадагы экран жана кезек {open ? '▲' : '▼'}</Text>
        <Text style={styles.muted}>Телевизордо: ким жумушта, бүгүн канча саат жана канча иш кылды, акциялар, баалар. Акча суммалары көрүнбөйт.</Text>
      </Pressable>
      {open && (
        <View style={{ gap: 8 }}>
          <Text style={styles.muted}>Телевизордун (Smart TV / Android TV приставка) браузеринде 📺 шилтемени ачып, ⛶ баскычы менен толук экранга коюңуз. Эшиктин жанына планшет койсоңуз — 🎫 шилтемени ачыңыз: телефону жок кардар басып номер алат.</Text>
          {branches.map((b) => (
            <View key={b} style={styles.row}>
              <Text style={styles.b}>📍 {b}</Text>
              <Text selectable style={styles.url}>📺 {link(b)}</Text>
              <Text selectable style={styles.url}>🎫 Кезек планшети: {kiosk(b)}</Text>
              <View style={{ flexDirection: 'row', gap: 14 }}>
                <Pressable onPress={() => Linking.openURL(link(b)).catch(() => {})} accessibilityRole="link">
                  <Text style={styles.a}>Экранды ачуу</Text>
                </Pressable>
                <Pressable onPress={() => Linking.openURL(kiosk(b)).catch(() => {})} accessibilityRole="link">
                  <Text style={styles.a}>Планшетти ачуу</Text>
                </Pressable>
                {Platform.OS === 'web' && (
                  <Pressable onPress={() => copy(link(b))} accessibilityRole="button">
                    <Text style={styles.a}>{copied === link(b) ? 'Көчүрүлдү ✅' : 'Көчүрүү'}</Text>
                  </Pressable>
                )}
              </View>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  h: { fontWeight: '900', color: colors.text, fontSize: 16 },
  b: { fontWeight: '800', color: colors.text },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  row: { gap: 4, backgroundColor: colors.bg, borderRadius: radius.md, padding: 10 },
  url: { color: colors.text, fontSize: 12.5 },
  a: { color: colors.primary, fontWeight: '800' },
});
