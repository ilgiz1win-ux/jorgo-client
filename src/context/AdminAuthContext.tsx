import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { LOCAL_ADMIN_PIN } from '../config/backend';
import { supabase } from '../lib/supabase';
import { markAdminDevice } from '../lib/analytics';
import { AdminRole, checkIsAdmin, fetchAdminBranch, fetchAdminRole } from '../lib/account';
import { AdminMaster, claimAdminInvite, EMAIL_RE, fetchAdminMaster, localMasterByEmail } from '../lib/masterLogins';

type AdminAuth = {
  ready: boolean;
  authed: boolean;
  // Кирген, бирок админ эмес (кардар аккаунту)
  notAdmin: boolean;
  email: string | null;
  role: AdminRole;
  // Точка ролу болсо — кайсы точка
  branch: string;
  // Мастердин өз аккаунту (точка ролу + мастер): ремонт ушул мастердин атына жазылат
  master: AdminMaster | null;
  // Supabase: email + сырсөз. Жергиликтүү режим: password = PIN.
  login: (email: string, password: string) => Promise<string | null>;
  // Gmail коду менен кирүү (мастерлер): адегенде код жөнөтүлөт, анан код текшерилет
  sendCode: (email: string) => Promise<string | null>;
  verifyCode: (email: string, code: string) => Promise<string | null>;
  logout: () => Promise<void>;
};

const Ctx = createContext<AdminAuth | null>(null);
// Демо: Gmail коду менен кирген мастер барак алмашканда чыгып кетпеши үчүн
const LOCAL_MASTER = 'jorgo.local.adminMasterSession';

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!supabase);
  const [email, setEmail] = useState<string | null>(null);
  const [authed, setAuthed] = useState(false);
  const [notAdmin, setNotAdmin] = useState(false);
  const [role, setRole] = useState<AdminRole>('all');
  const [branch, setBranch] = useState('');
  const [master, setMaster] = useState<AdminMaster | null>(null);

  useEffect(() => {
    if (supabase) return;
    AsyncStorage.getItem(LOCAL_MASTER).then((v) => {
      const m = v ? (JSON.parse(v) as AdminMaster & { email: string }) : null;
      if (!m) return;
      setMaster({ id: m.id, name: m.name, branch: m.branch });
      setRole('branch');
      setBranch(m.branch);
      setEmail(m.email);
      setAuthed(true);
    });
  }, []);

  useEffect(() => {
    if (!supabase) return;
    // Сессия бар болсо да, админдер тизмесинде барбы — текшеребиз
    const apply = async (hasSession: boolean, mail: string | null) => {
      // Мастерге Gmail коюлган болсо — биринчи киргенде админдер тизмесине кошулат
      if (hasSession) await claimAdminInvite();
      const admin = hasSession ? await checkIsAdmin() : false;
      if (admin) {
        const r = await fetchAdminRole();
        setRole(r);
        setBranch(r === 'branch' ? await fetchAdminBranch() : '');
        setMaster(r === 'branch' ? await fetchAdminMaster() : null);
      }
      setAuthed(hasSession && admin);
      setNotAdmin(hasSession && !admin);
      setEmail(mail);
      if (hasSession && admin) markAdminDevice();
      setReady(true);
    };
    supabase.auth.getSession().then(({ data }) => apply(!!data.session, data.session?.user.email ?? null));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') apply(!!session, session?.user.email ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const login: AdminAuth['login'] = async (mail, password) => {
    if (!supabase) {
      if (password === LOCAL_ADMIN_PIN) {
        await AsyncStorage.removeItem(LOCAL_MASTER);
        setMaster(null);
        setRole('all');
        setBranch('');
        setAuthed(true);
        setEmail('admin');
        return null;
      }
      return 'PIN-код туура эмес';
    }
    const { error } = await supabase.auth.signInWithPassword({ email: mail.trim().toLowerCase(), password });
    if (!error) {
      if (!(await checkIsAdmin())) {
        await supabase.auth.signOut();
        return 'Бул аккаунт админ эмес. Админдин email жана сырсөзүн жазыңыз.';
      }
      return null;
    }
    const msg = error.message.toLowerCase();
    if (msg.includes('not confirmed')) return 'Email ырастала элек. Supabase → Authentication → Users бөлүмүндө колдонуучуну ырастаңыз.';
    if (msg.includes('invalid login')) return 'Email же сырсөз туура эмес';
    if (msg.includes('fetch') || msg.includes('network')) return 'Серверге туташуу болбоду. Интернетти текшериңиз.';
    return `Кирүү болбоду: ${error.message}`;
  };

  const sendCode: AdminAuth['sendCode'] = async (mail) => {
    const e = mail.trim().toLowerCase();
    if (!EMAIL_RE.test(e)) return 'Gmail дарегин туура жазыңыз';
    if (!supabase) return (await localMasterByEmail(e)) ? null : 'Бул Gmail мастерге коюлган эмес (демо)';
    const { error } = await supabase.auth.signInWithOtp({ email: e, options: { shouldCreateUser: true } });
    if (!error) return null;
    const msg = error.message.toLowerCase();
    if (msg.includes('rate') || msg.includes('seconds')) return 'Код жакында эле жөнөтүлдү — бир аз күтүп, кайра басыңыз';
    if (msg.includes('fetch') || msg.includes('network')) return 'Серверге туташуу болбоду. Интернетти текшериңиз.';
    return `Код жөнөтүлгөн жок: ${error.message}`;
  };

  const verifyCode: AdminAuth['verifyCode'] = async (mail, code) => {
    const e = mail.trim().toLowerCase();
    const token = code.replace(/\D/g, '');
    if (token.length < 6) return 'Почтага келген кодду жазыңыз';
    if (!supabase) {
      const m = await localMasterByEmail(e);
      if (!m) return 'Бул Gmail мастерге коюлган эмес (демо)';
      await AsyncStorage.setItem(LOCAL_MASTER, JSON.stringify({ ...m, email: e }));
      setMaster(m);
      setRole('branch');
      setBranch(m.branch);
      setEmail(e);
      setAuthed(true);
      return null;
    }
    const { error } = await supabase.auth.verifyOtp({ email: e, token, type: 'email' });
    if (error) return error.message.toLowerCase().includes('expired') || error.message.toLowerCase().includes('invalid') ? 'Код туура эмес же мөөнөтү өтүп кетти' : `Кирүү болбоду: ${error.message}`;
    await claimAdminInvite();
    if (!(await checkIsAdmin())) {
      await supabase.auth.signOut();
      return 'Бул Gmail админ панелге кошулган эмес. Башкы админ «Мастерлер» бөлүмүндө сиздин Gmail\'иңизди жазышы керек.';
    }
    return null;
  };

  const logout = async () => {
    if (supabase) await supabase.auth.signOut();
    setMaster(null);
    if (!supabase) {
      setRole('all');
      await AsyncStorage.removeItem(LOCAL_MASTER);
    }
    setAuthed(false);
    setNotAdmin(false);
    setEmail(null);
  };

  return <Ctx.Provider value={{ ready, authed, notAdmin, email, role, branch, master, login, sendCode, verifyCode, logout }}>{children}</Ctx.Provider>;
}

export function useAdminAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return ctx;
}
