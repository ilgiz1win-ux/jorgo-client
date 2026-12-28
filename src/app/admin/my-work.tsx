import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { MasterWork } from '../../components/master/MasterWork';
import { Button } from '../../components/ui';
import { useAdminAuth } from '../../context/AdminAuthContext';

// Админ панелдеги мастердин барагы («Менин ишим»)
export default function MyWork() {
  const { master } = useAdminAuth();
  return (
    <MasterWork
      me={master}
      actions={
        <View style={styles.row}>
          <Button title="QR сканер · ремонт" icon="qrcode-scan" onPress={() => router.push('/admin/scan')} style={{ flex: 1 }} />
          <Button title="Ремонттарым" icon="wrench-cog" variant="outline" onPress={() => router.push('/admin/bike-repairs')} style={{ flex: 1 }} />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' } });
