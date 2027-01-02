import { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SHOP } from '../config/shop';
import { useCatalog } from '../context/CatalogContext';
import { useContent } from '../context/ContentContext';
import type { Product, Promo } from '../data/products';
import { formatPrice } from '../lib/format';
import { hhmm } from '../lib/masterWork';
import { announce, unlockSound } from '../lib/announce';
import { beep, fetchQueueBoard, QBoard, qServiceLabel, sourceIcon } from '../lib/queue';
import { BoardMaster, fetchBoard } from '../lib/screen';

// Точкадагы экран (телевизор / планшет): ким жумушта, бүгүн канча иштеди, акциялар жана товарлардын баалары.
// Ачуу: сайттын дареги + /screen?branch=<точка>. Экран кирүүсүз иштейт — акча суммалары, кардарлар, чектер көрсөтүлбөйт.

const L_BRANCH = 'jorgo.screen.branch';
const ALL = '*';
const SLIDE_MS = 9000;
const WEEKDAYS = ['Жекшемби', 'Дүйшөмбү', 'Шейшемби', 'Шаршемби', 'Бейшемби', 'Жума', 'Ишемби'];
const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const LOGO = require('../../assets/brand/logo.png');

const fmtMin = (n: number) => (n < 60 ? `${n} мүн` : `${Math.floor(n / 60)} с ${n % 60 ? `${n % 60} мүн` : ''}`.trim());
const bishkekNow = () => new Date(Date.now() + 6 * 3600000);

type Slide = { kind: 'promo'; promo: Promo } | { kind: 'products'; items: Product[]; page: number; pages: number };

export default function BranchScreen() {
  const params = useLocalSearchParams<{ branch?: string }>();
  const { masters } = useContent();
  const { products, promos, refresh } = useCatalog();
  const { width, height } = useWindowDimensions();
  const wide = width >= 900 && width > height * 0.9;
  const k = Math.max(0.7, Math.min(1.7, (wide ? width / 1400 : width / 700)));

  const [branch, setBranch] = useState<string | null | undefined>(undefined);
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    if (params.branch) {
      setBranch(params.branch === 'all' ? ALL : params.branch);
      return;
    }
    AsyncStorage.getItem(L_BRANCH)
      .then((v) => setBranch(v))
      .catch(() => setBranch(null));
  }, [params.branch]);
  const choose = (b: string) => {
    setBranch(b);
    setPicking(false);
    AsyncStorage.setItem(L_BRANCH, b).catch(() => {});
  };
  const branches = useMemo(() => [...new Set([...SHOP.branches, ...masters.map((m) => m.branch).filter(Boolean)])], [masters]);

  // Саат
  const [now, setNow] = useState(bishkekNow());
  useEffect(() => {
    const t = setInterval(() => setNow(bishkekNow()), 15000);
    return () => clearInterval(t);
  }, []);

  // Мастерлер: ар бир мүнөт сайын
  const [board, setBoard] = useState<BoardMaster[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const loadBoard = useCallback(() => {
    if (!branch) return;
    fetchBoard(branch === ALL ? '' : branch, masters)
      .then((b) => {
        setBoard(b);
        setErr(null);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [branch, masters]);
  useEffect(() => {
    loadBoard();
    const t = setInterval(loadBoard, 60000);
    return () => clearInterval(t);
  }, [loadBoard]);
  // Баалар / акциялар: 15 мүнөт сайын жаңыланат
  useEffect(() => {
    const t = setInterval(() => refresh().catch(() => {}), 15 * 60000);
    return () => clearInterval(t);
  }, [refresh]);

  // Вебде колдонмо телефондун туурасында турат — экран үчүн бүт туурасын алабыз (public/index.html: html.tv)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.classList.add('tv');
    return () => document.documentElement.classList.remove('tv');
  }, []);

  // Экран өчпөсүн (браузерде)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined') return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const req = () => nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {});
    req();
    const onVis = () => document.visibilityState === 'visible' && req();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      lock?.release().catch(() => {});
    };
  }, []);

  // Товарлардын тактасы: аянтка жараша мамыча/катар — карта чарчыга жакын болсун, сүрөт чоң көрүнсүн
  const [showSize, setShowSize] = useState<{ w: number; h: number } | null>(null);
  const grid = useMemo(() => {
    const w = showSize?.w ?? width * 0.66;
    const h = (showSize?.h ?? height * 0.75) - 60;
    const opts = [
      { cols: 4, rows: 2 },
      { cols: 3, rows: 2 },
      { cols: 2, rows: 2 },
      { cols: 4, rows: 1 },
      { cols: 3, rows: 1 },
      { cols: 2, rows: 3 },
    ];
    let best = opts[1];
    let score = Infinity;
    for (const o of opts) {
      const cw = w / o.cols;
      const ch = h / o.rows;
      if (cw < 200 || ch < 200) continue;
      const d = Math.abs(Math.log(cw / ch / 1.0));
      if (d < score) {
        score = d;
        best = o;
      }
    }
    return best;
  }, [showSize, width, height]);
  const perPage = grid.cols * grid.rows;

  // Слайддар: акциялар + товарлар (арзандатылгандар алдыда)
  const slides = useMemo<Slide[]>(() => {
    const list = products
      .filter((p) => p.inStock && p.price > 0)
      .sort((a, b) => Number(!!b.oldPrice) - Number(!!a.oldPrice) || Number(!!b.badge || !!b.popular) - Number(!!a.badge || !!a.popular))
      .slice(0, perPage * 5);
    const pages = Math.ceil(list.length / perPage);
    const prodSlides: Slide[] = Array.from({ length: pages }, (_, i) => ({ kind: 'products', items: list.slice(i * perPage, (i + 1) * perPage), page: i + 1, pages }));
    const promoSlides: Slide[] = promos.filter((p) => p.active).map((p) => ({ kind: 'promo', promo: p }));
    // Акция ↔ товар алмашып көрсөтүлөт
    const out: Slide[] = [];
    for (let i = 0; i < Math.max(promoSlides.length, prodSlides.length); i++) {
      if (promoSlides[i]) out.push(promoSlides[i]);
      if (prodSlides[i]) out.push(prodSlides[i]);
    }
    return out;
  }, [products, promos, perPage]);
  const [idx, setIdx] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (slides.length < 2) return;
    const t = setInterval(() => {
      Animated.timing(fade, { toValue: 0, duration: 350, useNativeDriver: Platform.OS !== 'web' }).start(() => {
        setIdx((i) => (i + 1) % slides.length);
        Animated.timing(fade, { toValue: 1, duration: 450, useNativeDriver: Platform.OS !== 'web' }).start();
      });
    }, SLIDE_MS);
    return () => clearInterval(t);
  }, [slides.length, fade]);
  const slide = slides.length ? slides[idx % slides.length] : null;

  // Сайттын QR'ы (браузерде)
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const url = window.location.origin + window.location.pathname.replace(/\/screen\/?$/, '/');
    import('qrcode')
      .then((m) => m.toDataURL(url, { margin: 1, width: 360, color: { dark: '#14532D', light: '#FFFFFF' } }))
      .then(setQr)
      .catch(() => {});
  }, []);

  // Кезек: 5 секунд сайын; жаңы номер чакырылса — үн жана жарык
  const [queue, setQueue] = useState<QBoard | null>(null);
  const [flash, setFlash] = useState(false);
  const lastCall = useRef<string | null>(null);
  // Үн: браузер үчүн бир жолу басуу керек. Тандоо эсте калат.
  const [sound, setSound] = useState(false);
  const soundRef = useRef(false);
  soundRef.current = sound;
  // Бет кайра ачылганда браузер үндү бир басуудан кийин гана уруксат берет
  const [needTap, setNeedTap] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem('jorgo.screen.sound')
      .then((v) => {
        if (v !== '1') return;
        setSound(true);
        const ua = (typeof navigator !== 'undefined' ? (navigator as { userActivation?: { hasBeenActive: boolean } }).userActivation : undefined);
        if (!ua?.hasBeenActive) setNeedTap(true);
      })
      .catch(() => {});
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const on = () => {
      unlockSound();
      setNeedTap(false);
    };
    window.addEventListener('pointerdown', on);
    window.addEventListener('keydown', on);
    return () => {
      window.removeEventListener('pointerdown', on);
      window.removeEventListener('keydown', on);
    };
  }, []);
  const toggleSound = async () => {
    const on = !sound || needTap;
    setNeedTap(false);
    if (on) await unlockSound();
    setSound(on);
    AsyncStorage.setItem('jorgo.screen.sound', on ? '1' : '0').catch(() => {});
    if (on) announce(queue?.called.find((c) => c.status === 'called')?.number ?? 101);
  };
  useEffect(() => {
    if (!branch) return;
    const load = () =>
      fetchQueueBoard(branch === ALL ? '' : branch)
        .then((q) => {
          const c0 = q.called.find((c) => c.status === 'called');
          const top = c0 ? `${c0.number}@${c0.calledAt}` : null;
          if (top && lastCall.current !== null && top !== lastCall.current) {
            if (soundRef.current && c0) announce(c0.number);
            else beep();
            setFlash(true);
            setTimeout(() => setFlash(false), 6000);
          }
          lastCall.current = top ?? '';
          setQueue(q);
        })
        .catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [branch]);

  const [isFull, setIsFull] = useState(false);
  const goFull = () => {
    if (Platform.OS !== 'web') return;
    document.documentElement.requestFullscreen?.().then(() => setIsFull(true)).catch(() => {});
  };

  if (branch === undefined) return <View style={styles.root} />;
  if (!branch || picking)
    return (
      <ScrollView style={styles.root} contentContainerStyle={styles.pick}>
        <Stack.Screen options={{ headerShown: false, title: 'Экран' }} />
        <Image source={LOGO} style={{ width: 120, height: 120 }} resizeMode="contain" />
        <Text style={styles.pickH}>📺 Бул экран кайсы точкада турат?</Text>
        <Text style={styles.pickSub}>Бир жолу тандаңыз — экран эстеп калат.</Text>
        {branches.map((b) => (
          <Pressable key={b} style={styles.pickBtn} onPress={() => choose(b)} accessibilityRole="button">
            <Text style={styles.pickBtnT}>📍 {b}</Text>
          </Pressable>
        ))}
        <Pressable style={[styles.pickBtn, { backgroundColor: '#1F2937' }]} onPress={() => choose(ALL)} accessibilityRole="button">
          <Text style={styles.pickBtnT}>Бардык точкалар</Text>
        </Pressable>
      </ScrollView>
    );

  const working = (board ?? []).filter((m) => m.working);
  const date = `${WEEKDAYS[now.getUTCDay()]}, ${now.getUTCDate()}-${MONTHS[now.getUTCMonth()]}`;
  const time = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`;

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false, title: 'Jorgo · экран' }} />
      <Backdrop />
      {/* Жогорку тилке */}
      <View style={[styles.top, { paddingVertical: 10 * k, paddingHorizontal: 20 * k }]}>
        <Image source={LOGO} style={{ width: 56 * k, height: 56 * k }} resizeMode="contain" />
        <View style={{ flex: 1 }}>
          <Text style={[styles.brand, { fontSize: 26 * k }]}>Jorgo Eco Service</Text>
          <Pressable onLongPress={() => setPicking(true)} delayLongPress={1500} accessibilityHint="Точканы алмаштыруу үчүн басып туруңуз">
            <Text style={[styles.branch, { fontSize: 16 * k }]}>📍 {branch === ALL ? 'Бардык точкалар' : branch}</Text>
          </Pressable>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[styles.clock, { fontSize: 38 * k }]}>{time}</Text>
          <Text style={[styles.date, { fontSize: 14 * k }]}>{date}</Text>
        </View>
        {Platform.OS === 'web' && (
          <Pressable onPress={toggleSound} style={[styles.soundBtn, (!sound || needTap) && styles.soundOff]} accessibilityRole="button" accessibilityLabel={sound ? 'Үндү өчүрүү' : 'Үндү күйгүзүү'}>
            <MaterialCommunityIcons name={sound && !needTap ? 'volume-high' : 'volume-off'} size={24 * k} color="#fff" />
            {(!sound || needTap) && <Text style={[styles.soundT, { fontSize: 14 * k }]}>{needTap ? 'Үн үчүн басыңыз' : 'Үндү күйгүзүү'}</Text>}
          </Pressable>
        )}
        {Platform.OS === 'web' && !isFull && (
          <Pressable onPress={goFull} style={styles.fullBtn} accessibilityLabel="Толук экран">
            <MaterialCommunityIcons name="fullscreen" size={28 * k} color="#fff" />
          </Pressable>
        )}
      </View>

      <View style={[styles.body, { flexDirection: wide ? 'row' : 'column', gap: 14 * k, padding: 14 * k }]}>
        {/* Сол тилке: кезек, мастерлер, QR */}
        <View style={[{ gap: 12 * k, minHeight: 0 }, wide ? { width: '31%' } : { flexShrink: 0 }]}>
          {queue && (queue.called.length > 0 || queue.waiting > 0 || queue.closed || !!queue.ready?.length) && (
            <View style={[styles.queue, { padding: 14 * k, gap: 10 * k }, flash && styles.queueFlash]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.panelH, { fontSize: 22 * k }]}>🎫 Кезек</Text>
                <Text style={[styles.qWaitPill, { fontSize: 14 * k, paddingHorizontal: 10 * k, paddingVertical: 4 * k }]}>
                  {queue.closed ? 'Эртеңки' : 'Күтүп жатат'}: {queue.waiting}
                </Text>
              </View>
              {queue.closed && (
                <Text style={[styles.qClosed, { fontSize: 15 * k, padding: 8 * k }]}>🧹 {queue.closeHour}:00 — уборка. Күтүп жаткандар эртеңки кезекке ошол эле номери менен жылды.</Text>
              )}
              {queue.called.slice(0, 3).map((c) => {
                const srv = c.status === 'serving';
                const hold = c.status === 'hold';
                return (
                  <View key={c.number} style={[styles.qCall, { paddingHorizontal: 12 * k, paddingVertical: 8 * k, gap: 12 * k }, hold ? styles.qHold : srv ? styles.qServing : styles.qCalled]}>
                    <Text style={[styles.qNum, { fontSize: 46 * k }]}>{c.number}</Text>
                    <View style={{ flex: 1, gap: 1 }}>
                      <Text style={[styles.qState, { fontSize: 12 * k }]}>{hold ? '⏸ ЖООП КҮТҮЛҮҮДӨ' : srv ? '🔧 ЖАСАЛЫП ЖАТАТ' : '🔔 ЧАКЫРЫЛДЫ'}</Text>
                      <Text style={[styles.qTo, { fontSize: 19 * k }]} numberOfLines={1}>
                        → {c.masterName}
                      </Text>
                      <Text style={[styles.qWork, { fontSize: 14 * k }]} numberOfLines={1}>
                        {c.note || qServiceLabel(c.service)}
                      </Text>
                    </View>
                  </View>
                );
              })}
              {queue.called.length > 3 && <Text style={[styles.dim, { fontSize: 13 * k }]}>+ дагы {queue.called.length - 3} кардар иштелип жатат</Text>}
              {queue.next.length > 0 && (
                <View style={{ gap: 6 * k }}>
                  <Text style={[styles.dim, { fontSize: 13 * k, fontWeight: '800' }]}>КИЙИНКИЛЕР</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 * k }}>
                    {queue.next.slice(0, 8).map((n) => (
                      <Text key={n.number} style={[styles.qChip, { fontSize: 20 * k, paddingHorizontal: 10 * k, paddingVertical: 3 * k }]}>
                        {n.number}
                      </Text>
                    ))}
                  </View>
                </View>
              )}
              {!!queue.ready?.length && (
                <Text style={[styles.qReady, { fontSize: 15 * k, padding: 8 * k }]}>📦 Даяр, алып кетиңиз: {queue.ready.slice(0, 10).join(', ')}</Text>
              )}
            </View>
          )}

          <View style={[styles.panel, { padding: 12 * k, gap: 8 * k }, wide ? { flex: 1, minHeight: 0 } : null]}>
            <Text style={[styles.panelH, { fontSize: 18 * k }]}>👨‍🔧 Бүгүн жумушта: {working.length}</Text>
            {err && <Text style={{ color: '#DC2626', fontSize: 13 * k }}>{err}</Text>}
            <ScrollView contentContainerStyle={{ gap: 8 * k }} showsVerticalScrollIndicator={false} horizontal={!wide}>
              {board === null && !err && <Text style={[styles.dim, { fontSize: 14 * k }]}>Жүктөлүүдө…</Text>}
              {board?.length === 0 && <Text style={[styles.dim, { fontSize: 14 * k }]}>Бул точкада мастер жок.</Text>}
              {board?.map((m) => (
                <View key={m.id} style={[styles.master, { padding: 8 * k, gap: 10 * k }, !m.working && { opacity: 0.55 }, !wide && { minWidth: 260 * k }]}>
                  <View style={[styles.ava, { width: 46 * k, height: 46 * k, borderRadius: 23 * k, borderColor: m.working ? '#22C55E' : '#CBD5E1' }]}>
                    {m.photoUrl ? <Image source={{ uri: m.photoUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <MaterialCommunityIcons name="account-hard-hat" size={26 * k} color="#A7F3D0" />}
                  </View>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={[styles.mName, { fontSize: 17 * k }]} numberOfLines={1}>
                      {m.name}
                    </Text>
                    <Text style={[styles.mState, { fontSize: 13 * k, color: m.working ? '#15803D' : m.firstIn ? '#B45309' : '#6B7280' }]} numberOfLines={1}>
                      {m.working ? `● Жумушта · ${hhmm(m.firstIn)}төн бери` : m.firstIn ? `Кетти ${hhmm(m.lastOut)}` : 'Келе элек'}
                    </Text>
                  </View>
                  {!!m.firstIn && (
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.mBig, { fontSize: 15 * k }]}>{fmtMin(m.minutes)}</Text>
                      <Text style={[styles.mBig, { fontSize: 13 * k, color: '#1D4ED8' }]}>{m.jobs} иш</Text>
                    </View>
                  )}
                </View>
              ))}
            </ScrollView>
          </View>

          {qr && wide && (
            <View style={[styles.qrBox, { padding: 10 * k, gap: 10 * k }]}>
              <Image source={{ uri: qr }} style={{ width: 84 * k, height: 84 * k, borderRadius: 8 }} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.qrT, { fontSize: 16 * k }]}>📱 Кезек жана заказ телефондон</Text>
                <Text style={[styles.dim, { fontSize: 13 * k }]}>QR'ды камера менен окутуңуз · {SHOP.phone}</Text>
              </View>
            </View>
          )}
        </View>

        {/* Оң жак: акциялар жана баалар */}
        <Animated.View style={[styles.show, { opacity: fade, padding: 14 * k, paddingBottom: 28 * k }]} onLayout={(e) => setShowSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
          {!slide && <Text style={[styles.dim, { fontSize: 20 * k, textAlign: 'center' }]}>Акциялар жана товарлар жүктөлүүдө…</Text>}
          {slide?.kind === 'promo' && <PromoSlide p={slide.promo} k={k} />}
          {slide?.kind === 'products' && <ProductsSlide s={slide} k={k} cols={grid.cols} />}
          {slides.length > 1 && (
            <View style={styles.dots}>
              {slides.map((_, i) => (
                <View key={i} style={[styles.dot, { width: 9 * k, height: 9 * k, borderRadius: 5 * k }, i === idx % slides.length && { backgroundColor: '#22C55E', width: 24 * k }]} />
              ))}
            </View>
          )}
        </Animated.View>
      </View>
    </View>
  );
}

// Арткы фон: караңгы жашыл градиент, бурчтарда жумшак жарык тактар жана ачык-жашыл майда чекиттер
function Backdrop() {
  const { width, height } = useWindowDimensions();
  const big = Math.max(width, height);
  const glow = (size: number, color: string, pos: object) => (
    <View pointerEvents="none" style={[styles.glow, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }, pos]} />
  );
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop]}>
      {glow(big * 0.75, 'rgba(134,239,172,0.45)', { top: -big * 0.35, right: -big * 0.2 })}
      {glow(big * 0.6, 'rgba(153,246,228,0.40)', { bottom: -big * 0.3, left: -big * 0.2 })}
      {glow(big * 0.35, 'rgba(254,240,138,0.30)', { top: height * 0.35, left: width * 0.38 })}
      {Platform.OS === 'web' && <View style={[StyleSheet.absoluteFill, styles.dotsBg]} />}
    </View>
  );
}

function PromoSlide({ p, k }: { p: Promo; k: number }) {
  return (
    <View style={[styles.promo, { backgroundColor: p.color || '#DC2626' }]}>
      {p.imageUrl ? <Image source={{ uri: p.imageUrl }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} resizeMode="cover" /> : null}
      <Text style={[styles.promoTag, { fontSize: 22 * k, paddingHorizontal: 16 * k, paddingVertical: 6 * k }]}>🔥 АКЦИЯ</Text>
      <Text style={[styles.promoTitle, { fontSize: 64 * k }]}>{p.title}</Text>
      {!!p.text && <Text style={[styles.promoText, { fontSize: 30 * k }]}>{p.text}</Text>}
    </View>
  );
}

function ProductsSlide({ s, k, cols }: { s: Extract<Slide, { kind: 'products' }>; k: number; cols: number }) {
  const rows = Array.from({ length: Math.ceil(s.items.length / cols) }, (_, r) => s.items.slice(r * cols, r * cols + cols));
  return (
    <View style={{ flex: 1, gap: 10 * k }}>
      <View style={styles.rowBetween}>
        <Text style={[styles.panelH, { fontSize: 24 * k }]}>🛒 Баалар</Text>
        {s.pages > 1 && <Text style={[styles.dim, { fontSize: 15 * k }]}>{s.page} / {s.pages}</Text>}
      </View>
      {/* Катарлар бийиктикти бөлүшөт: сүрөт калган оруну толук алат, аты жана баасы дайыма көрүнөт */}
      <View style={{ flex: 1, gap: 12 * k, minHeight: 0 }}>
        {rows.map((row, r) => (
          <View key={r} style={{ flex: 1, flexDirection: 'row', gap: 12 * k, minHeight: 0 }}>
            {row.map((p) => {
              const sale = !!p.oldPrice && p.oldPrice > p.price;
              return (
                <View key={p.id} style={[styles.card, { flex: 1, minHeight: 0 }]}>
                  <View style={[styles.pic, { flex: 1 }]}>
                    {p.imageUrl ? (
                      <Image source={{ uri: p.imageUrl }} style={[StyleSheet.absoluteFill, { margin: 2 * k }]} resizeMode="contain" />
                    ) : p.image ? (
                      <Image source={p.image} style={[StyleSheet.absoluteFill, { margin: 2 * k }]} resizeMode="contain" />
                    ) : (
                      <MaterialCommunityIcons name={p.icon} size={64 * k} color="#15803D" />
                    )}
                    {sale && <Text style={[styles.sale, { fontSize: 16 * k }]}>−{Math.round((1 - p.price / p.oldPrice!) * 100)}%</Text>}
                  </View>
                  <View style={[styles.cardInfo, { paddingHorizontal: 10 * k, paddingVertical: 6 * k, gap: 1 }]}>
                    <Text style={[styles.pName, { fontSize: 14 * k, lineHeight: 17 * k }]} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 * k }}>
                      <Text style={[styles.price, { fontSize: 19 * k, flexShrink: 0 }, sale && { color: '#DC2626' }]}>{formatPrice(p.price)}</Text>
                      {sale && (
                        <Text style={[styles.old, { fontSize: 12 * k, flexShrink: 1 }]} numberOfLines={1}>
                          {formatPrice(p.oldPrice!)}
                        </Text>
                      )}
                    </View>
                  </View>
                </View>
              );
            })}
            {Array.from({ length: cols - row.length }, (_, i) => (
              <View key={'e' + i} style={{ flex: 1 }} />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const SHADOW = { shadowColor: '#0F2A1C', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } };

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F4F7F5', overflow: 'hidden' },
  backdrop: { overflow: 'hidden' },
  glow: { position: 'absolute', ...(Platform.OS === 'web' ? ({ filter: 'blur(90px)' } as object) : { opacity: 0.6 }) },
  dotsBg: (Platform.OS === 'web'
    ? { backgroundImage: 'radial-gradient(rgba(21,128,61,0.10) 1px, transparent 1.4px)', backgroundSize: '22px 22px' }
    : {}) as object,
  top: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#14532D' },
  brand: { color: '#fff', fontWeight: '900' },
  branch: { color: '#BBF7D0', fontWeight: '700' },
  clock: { color: '#fff', fontWeight: '900', fontVariant: ['tabular-nums'] },
  date: { color: '#BBF7D0', fontWeight: '600' },
  soundBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderRadius: 10, opacity: 0.7 },
  soundOff: { backgroundColor: '#B45309', opacity: 1 },
  soundT: { color: '#fff', fontWeight: '800' },
  fullBtn: { padding: 6, opacity: 0.6 },
  body: { flex: 1 },
  panel: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E3EBE6', ...SHADOW, borderRadius: 18, padding: 14, gap: 10, flexShrink: 1 },
  panelH: { color: '#0F2A1C', fontWeight: '900' },
  dim: { color: '#6B7280' },
  master: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F0FDF4', borderRadius: 14 },
  ava: { borderWidth: 3, backgroundColor: '#14532D', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  mName: { color: '#0F2A1C', fontWeight: '900' },
  mState: { fontWeight: '800' },
  mBig: { color: '#0F2A1C', fontWeight: '900', fontVariant: ['tabular-nums'] },
  qrBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#E3EBE6', ...SHADOW },
  qrT: { color: '#0F2A1C', fontWeight: '900' },
  show: { flex: 1, backgroundColor: 'rgba(255,255,255,0.55)', borderWidth: 1, borderColor: '#E3EBE6', borderRadius: 18, overflow: 'hidden', minHeight: 0 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardInfo: { backgroundColor: '#fff' },
  qWaitPill: { color: '#0B1410', backgroundColor: '#FACC15', borderRadius: 999, fontWeight: '900', overflow: 'hidden' },
  qChip: { color: '#0F2A1C', backgroundColor: '#E5E7EB', borderRadius: 8, fontWeight: '900', overflow: 'hidden', fontVariant: ['tabular-nums'] },
  promo: { flex: 1, borderRadius: 16, alignItems: 'center', justifyContent: 'center', padding: 30, gap: 18, overflow: 'hidden' },
  promoTag: { color: '#fff', fontWeight: '900', backgroundColor: 'rgba(0,0,0,0.25)', borderRadius: 999, overflow: 'hidden' },
  promoTitle: { color: '#fff', fontWeight: '900', textAlign: 'center' },
  promoText: { color: '#fff', fontWeight: '700', textAlign: 'center', opacity: 0.95 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start', justifyContent: 'space-between' },
  card: { backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#E3EBE6', ...SHADOW },
  pic: { backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', minHeight: 60, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  sale: { position: 'absolute', top: 6, left: 6, backgroundColor: '#DC2626', color: '#fff', fontWeight: '900', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  pName: { color: '#111827', fontWeight: '800' },
  price: { color: '#15803D', fontWeight: '900' },
  old: { color: '#9CA3AF', textDecorationLine: 'line-through', fontWeight: '700' },
  queue: { backgroundColor: '#fff', borderRadius: 18, borderWidth: 2, borderColor: '#86EFAC', ...SHADOW },
  queueFlash: { borderColor: '#FACC15', backgroundColor: '#FEFCE8' },
  qCall: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, borderWidth: 2 },
  qCalled: { borderColor: '#22C55E', backgroundColor: '#14532D' },
  qReady: { color: '#14532D', backgroundColor: '#DCFCE7', borderRadius: 8, fontWeight: '900' },
  qHold: { borderColor: '#F59E0B', backgroundColor: '#3B2A07' },
  qClosed: { color: '#92400E', backgroundColor: '#FEF3C7', borderRadius: 10, fontWeight: '800' },
  qServing: { borderColor: '#3B82F6', backgroundColor: '#172554' },
  qState: { color: '#E5E7EB', fontWeight: '900', letterSpacing: 0.5 },
  qWork: { color: '#F3F4F6', fontWeight: '700' },
  qNextRow: { color: '#374151', fontWeight: '700' },
  qNum: { color: '#fff', fontWeight: '900', fontVariant: ['tabular-nums'] },
  qTo: { color: '#BBF7D0', fontWeight: '800' },
  qNext: { color: '#0F2A1C', fontWeight: '900', fontVariant: ['tabular-nums'] },
  dots: { position: 'absolute', left: 0, right: 0, bottom: 12, flexDirection: 'row', gap: 6, justifyContent: 'center' },
  dot: { backgroundColor: '#CBD5E1' },
  pick: { alignItems: 'center', gap: 14, padding: 30 },
  pickH: { color: '#0F2A1C', fontSize: 26, fontWeight: '900', textAlign: 'center' },
  pickSub: { color: '#9CA3AF', fontSize: 16, marginBottom: 10 },
  pickBtn: { backgroundColor: '#15803D', borderRadius: 14, paddingVertical: 18, paddingHorizontal: 28, minWidth: 320, alignItems: 'center' },
  pickBtnT: { color: '#fff', fontSize: 20, fontWeight: '800' },
});
