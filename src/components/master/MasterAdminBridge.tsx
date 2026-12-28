import AsyncStorage from '@react-native-async-storage/async-storage';
import { ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { colors } from '../../config/theme';
import { AdminAuthProvider, useAdminAuth } from '../../context/AdminAuthContext';
import { useAccount } from '../../context/AccountContext';
import { localMasterByEmail } from '../../lib/masterLogins';
import { supabase } from '../../lib/supabase';

// Кардардын колдонмосундагы мастер: ремонт жазуу жана QR сканер админдин куралдарын колдонот.
// Сессия бир эле (Supabase), ошондуктан мастер админ панелге өзүнчө кирбейт.
function Inner({ children }: { children: ReactNode }) {
  const { ready, authed, master } = useAdminAuth();
  if (!ready) return <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />;
  if (!authed || !master)
    return (
      <View style={{ padding: 24 }}>
        <Text style={{ textAlign: 'center', color: colors.muted }}>Бул бөлүм админ Gmail'ин «Мастерлер» бөлүмүнө жазган мастерлер үчүн гана.</Text>
      </View>
    );
  return <>{children}</>;
}

export function MasterAdminBridge({ children }: { children: ReactNode }) {
  const { profile } = useAccount();
  const [ok, setOk] = useState(!!supabase);
  // Демо: мастердин сессиясын админ куралдары окуй турган жерге жазабыз
  useEffect(() => {
    if (supabase || !profile?.email) return;
    localMasterByEmail(profile.email).then(async (m) => {
      if (m) await AsyncStorage.setItem('jorgo.local.adminMasterSession', JSON.stringify({ ...m, email: profile.email }));
      setOk(true);
    });
  }, [profile?.email]);
  if (!ok) return <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />;
  return (
    <AdminAuthProvider>
      <Inner>{children}</Inner>
    </AdminAuthProvider>
  );
}
