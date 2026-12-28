import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Chip, Field } from '../../components/ui';
import { useContent } from '../../context/ContentContext';
import { isRemote } from '../../config/backend';
import { colors } from '../../config/theme';
import { addAdmin, AdminRoleT, AdminUser, listAdmins, myUserId, removeAdmin, ROLE_LABEL, setAdminRole } from '../../lib/notifications';

const ROLES: AdminRoleT[] = ['rent', 'shop', 'all'];
const errText = (m: string) =>
  m.includes('admin_add') || m.includes('admin_set_role') || m.includes('p_role') ? 'SQL иштетиле элек (044_admin_roles.sql).' : m.includes('main admin') ? 'Муну башкы админ гана кыла алат.' : m;

// Админдерди башкаруу: кошуу (email же катталган телефон) жана алып салуу
export default function Admins() {
  const [list, setList] = useState<AdminUser[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [login, setLogin] = useState('');
  const [role, setRole] = useState<AdminRoleT>('rent');
  const [branch, setBranch] = useState('');
  const [editBranch, setEditBranch] = useState<string | null>(null);
  const { branches } = useContent();
  const [edit, setEdit] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setList(await listAdmins());
      setMe(await myUserId());
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setMsg({ ok: false, text: m.includes('admin_list') ? 'SQL иштетиле элек (010_notifications.sql).' : m });
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const add = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const ok = await addAdmin(login, role, branch);
      setMsg(ok ? { ok: true, text: 'Админ кошулду' } : { ok: false, text: 'Мындай колдонуучу табылган жок. Ал адам алгач колдонмодо катталышы керек (телефон менен) же Supabase\'те email менен түзүлүшү керек.' });
      if (ok) {
        setLogin('');
        load();
      }
    } catch (e) {
      setMsg({ ok: false, text: errText(e instanceof Error ? e.message : 'Ката кетти') });
    }
    setBusy(false);
  };

  const changeRole = async (id: string, r: AdminRoleT, b = '') => {
    setMsg(null);
    // Точка тандалса — адегенде кайсы точка экенин сурайбыз
    if (r === 'branch' && !b) return setEditBranch(id);
    try {
      await setAdminRole(id, r, b);
      setEdit(null);
      setEditBranch(null);
      load();
    } catch (e) {
      setMsg({ ok: false, text: errText(e instanceof Error ? e.message : 'Ката кетти') });
    }
  };

  const remove = async (id: string) => {
    setMsg(null);
    try {
      await removeAdmin(id);
      setConfirm(null);
      load();
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      setMsg({ ok: false, text: m.includes('last admin') ? 'Акыркы башкы админди алып салууга болбойт' : errText(m) || 'Ката кетти' });
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Text style={styles.hint}>
        Ижара админи ижара панелин гана көрөт жана ижара билдирмелерин гана алат (өтүнмө, төлөм күнү, партнерлор). Дүкөн админи дүкөн панелин гана көрөт (заказ, оңдоо, мастерлер). Точка — точканын телефону: QR сканер жана ижара велосипеддерин ремонттоо гана. Башкы админ баарын көрөт, каржыны жана админдерди башкарат.
      </Text>

      {list.map((a) => (
        <Card key={a.userId} style={{ gap: 10 }}>
        <View style={styles.row}>
          <MaterialCommunityIcons name={a.role === 'rent' ? 'bicycle-electric' : a.role === 'shop' ? 'store' : a.role === 'branch' ? 'store-marker' : 'shield-account'} size={24} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.login} numberOfLines={1}>
              {a.login}
              {a.userId === me ? '  (сиз)' : ''}
            </Text>
            <Pressable onPress={() => a.userId !== me && isRemote && setEdit(edit === a.userId ? null : a.userId)} hitSlop={6}>
              <Text style={styles.role}>
                {ROLE_LABEL[a.role]}
                {a.role === 'branch' && a.branch ? ` · ${a.branch}` : ''}
                {a.userId !== me && isRemote ? '  ✎' : ''}
              </Text>
            </Pressable>
          </View>
          {a.userId !== me && isRemote &&
            (confirm === a.userId ? (
              <Pressable onPress={() => remove(a.userId)} hitSlop={8}>
                <Text style={{ color: colors.danger, fontWeight: '800' }}>Алып салуу?</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => setConfirm(a.userId)} hitSlop={8} accessibilityLabel="Алып салуу">
                <MaterialCommunityIcons name="account-remove-outline" size={24} color={colors.danger} />
              </Pressable>
            ))}
        </View>
        {edit === a.userId && (
          <View style={styles.chips}>
            {ROLES.map((r) => (
              <Chip key={r} label={ROLE_LABEL[r]} active={a.role === r} onPress={() => changeRole(a.userId, r)} />
            ))}
          </View>
        )}
        {edit === a.userId && editBranch === a.userId && (
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>Кайсы точка?</Text>
            <View style={styles.chips}>
              {branches.map((b) => (
                <Chip key={b.name} label={b.name} active={a.branch === b.name} onPress={() => changeRole(a.userId, 'branch', b.name)} />
              ))}
            </View>
          </View>
        )}
        </Card>
      ))}

      {isRemote ? (
        <Card style={{ gap: 12 }}>
          <Text style={styles.h}>Жаңы админ кошуу</Text>
          <Field label="Телефон же email" value={login} onChangeText={setLogin} placeholder="+996 700 123 456" autoCapitalize="none" />
          <Text style={styles.label}>Кайсы панелге кирет?</Text>
          <View style={styles.chips}>
            {ROLES.map((r) => (
              <Chip key={r} label={ROLE_LABEL[r]} active={role === r} onPress={() => setRole(r)} />
            ))}
          </View>
          {role === 'branch' && (
            <>
              <Text style={styles.label}>Кайсы точканын телефону?</Text>
              <View style={styles.chips}>
                {branches.map((b) => (
                  <Chip key={b.name} label={b.name} active={branch === b.name} onPress={() => setBranch(b.name)} />
                ))}
              </View>
              <Text style={styles.hint}>Точканын телефону QR сканерди жана ремонтту гана көрөт. Ал телефондогу Gmail'ди (же номерди) жазыңыз.</Text>
            </>
          )}
          <Button title="Кошуу" icon="account-plus" disabled={busy || login.trim().length < 5 || (role === 'branch' && !branch)} onPress={add} />
        </Card>
      ) : (
        <Text style={styles.hint}>Демо режимде админдерди башкарууга болбойт.</Text>
      )}
      {msg && <Text style={{ color: msg.ok ? colors.success : colors.danger }}>{msg.text}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  login: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text },
  h: { fontSize: 16, fontWeight: '800', color: colors.text },
  role: { fontSize: 13, color: colors.primary, fontWeight: '700', marginTop: 2 },
  label: { fontSize: 13, fontWeight: '700', color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
