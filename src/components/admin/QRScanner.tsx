import { Text, View } from 'react-native';
import { colors } from '../../config/theme';

// Телефондогу админ колдонмодо камера сканери азырынча жок (жаңы APK керек) — вебдеги админ панелден скандаңыз.
export function QRScanner(_: { onCode: (text: string) => void; active: boolean }) {
  return (
    <View style={{ padding: 16, borderRadius: 16, backgroundColor: '#FFFBEB' }}>
      <Text style={{ color: colors.text, textAlign: 'center', lineHeight: 20 }}>
        Камера менен скандоо админ панелдин веб версиясында иштейт (телефондун браузеринен ачыңыз). Же төмөнкү талаага велосипеддин ID'син жазыңыз.
      </Text>
    </View>
  );
}
