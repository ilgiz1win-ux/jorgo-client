import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RequireAccount } from '../../components/account/RequireAccount';
import { PlaceEditor } from '../../components/rent/RentPickup';
import { CityPicker } from '../../components/sell/CityPicker';
import { Button, Card, Chip, Field } from '../../components/ui';
import { colors, radius } from '../../config/theme';
import { useAccount } from '../../context/AccountContext';
import { useContent } from '../../context/ContentContext';
import { useT } from '../../i18n';
import { createListing, DEFAULT_CITY, getListingSettings, ListingSettings, RentPeriod, MAX_PHOTOS, MAX_VIDEO_MB, PickedMedia, pickPhotos, pickVideo, takePhoto, uploadListingMedia } from '../../lib/listings';
import { hasPlace, Place, savePlace } from '../../lib/rentPickup';
import { fetchPlanStatus, PlanStatus } from '../../lib/partnerPlans';
import { fmtSom, myBalance } from '../../lib/wallet';

// Жаңы жарыя: сүрөттөр (1–8), видео (милдеттүү эмес), аталышы, баасы, сүрөттөмө, телефон
export default function NewListing() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  return (
    <RequireAccount next={kind === 'rent' ? '/sell/new?kind=rent' : '/sell/new'}>
      <Form />
    </RequireAccount>
  );
}

function Form() {
  const { t } = useT();
  const { sections } = useContent();
  // ?kind=rent — партнер велосипедин ижарага берет
  const isRent = useLocalSearchParams<{ kind?: string }>().kind === 'rent';
  const [period, setPeriod] = useState<RentPeriod>('day');
  const [place, setPlace] = useState<Place>({ address: '' });
  const [gps, setGps] = useState('');
  const [gpsAck, setGpsAck] = useState(false);
  const gpsOk = gps.replace(/\D/g, '').length >= 5 && gpsAck;
  const sectionOn = isRent ? sections.partnerRent.enabled : sections.sell.enabled;
  const { profile } = useAccount();
  const [photos, setPhotos] = useState<PickedMedia[]>([]);
  const [video, setVideo] = useState<PickedMedia | null>(null);
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [desc, setDesc] = useState('');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [city, setCity] = useState(DEFAULT_CITY);
  const [cfg, setCfg] = useState<ListingSettings | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // Ижара велосипеддеринин лимити (10 акысыз)
  const [plan, setPlan] = useState<PlanStatus | null>(null);

  useEffect(() => {
    getListingSettings().then(setCfg).catch(() => {});
    myBalance().then(setBalance).catch(() => {});
    if (isRent) fetchPlanStatus().then(setPlan).catch(() => {});
  }, [isRent]);
  const limitHit = !!plan && plan.used >= plan.limit;

  const fee = cfg && !cfg.free ? cfg.fee : 0;
  const priceN = parseInt(price.replace(/\D/g, ''), 10) || 0;
  const valid = city.trim().length >= 2 && photos.length > 0 && title.trim().length >= 3 && priceN > 0 && phone.replace(/\D/g, '').length >= 9 && (!fee || (balance ?? 0) >= fee) && (!isRent || (hasPlace(place) && gpsOk && !limitHit));

  const addPhotos = async () => {
    setError(null);
    const got = await pickPhotos(MAX_PHOTOS - photos.length).catch(() => []);
    setPhotos((p) => [...p, ...got].slice(0, MAX_PHOTOS));
  };
  const shoot = async () => {
    setError(null);
    const got = await takePhoto().catch(() => null);
    if (got) setPhotos((p) => [...p, got].slice(0, MAX_PHOTOS));
  };
  const addVideo = async (camera: boolean) => {
    setError(null);
    const v = await pickVideo(camera).catch(() => null);
    if (!v) return;
    if (v.size && v.size > MAX_VIDEO_MB * 1024 * 1024) return setError(t('ls.errBig'));
    setVideo(v);
  };

  const submit = async () => {
    if (!profile) return;
    if (!photos.length) return setError(t('ls.needPhoto'));
    setError(null);
    const total = photos.length + (video ? 1 : 0);
    try {
      const urls: string[] = [];
      for (let i = 0; i < photos.length; i++) {
        setBusy(t('ls.uploading', { n: i + 1, m: total }));
        urls.push(await uploadListingMedia(profile.id, photos[i]));
      }
      let videoUrl: string | undefined;
      if (video) {
        setBusy(t('ls.uploading', { n: total, m: total }));
        videoUrl = await uploadListingMedia(profile.id, video);
      }
      setBusy('…');
      const r = await createListing({ title: title.trim(), price: priceN, description: desc.trim(), phone: phone.trim(), photos: urls, video: videoUrl, kind: isRent ? 'rent' : 'sale', period, gps: isRent ? gps : undefined, city: city.trim() });
      if (r.ok && isRent) await savePlace(r.id, place).catch(() => {});
      setBusy(null);
      if (r.ok) return setDone(r.status === 'active' ? t('ls.sentActive') : t('ls.sentPending'));
      setError(r.error === 'gps' ? t('gps.err') : r.error === 'balance' ? t('ls.errBalance') : r.error === 'too_many' ? t('ls.errMany') : r.error === 'bike_limit' ? 'Акысыз велосипед орундары толду — «Менин эсебим» бөлүмүнөн кошумча орун алыңыз.' : r.error === 'disabled' ? t('sec.off.sell') : r.error === 'blocked' ? t('checkout.blocked') : r.error === 'login' ? t('acc.loginNeeded') : t('chat.error'));
    } catch (e) {
      setBusy(null);
      setError(e instanceof Error && e.message === 'too_big' ? t('ls.errBig') : t('chat.error'));
    }
  };

  if (!sectionOn && !done)
    return (
      <View style={{ padding: 16 }}>
        <Card style={{ alignItems: 'center', gap: 10 }}>
          <MaterialCommunityIcons name="tag-off" size={48} color={colors.danger} />
          <Text style={{ fontSize: 16, fontWeight: '800', textAlign: 'center', color: colors.text }}>{isRent ? t('sec.off.rent') : t('sec.off.sell')}</Text>
        </Card>
      </View>
    );

  if (done)
    return (
      <View style={{ padding: 16 }}>
        <Card style={{ alignItems: 'center', gap: 12 }}>
          <MaterialCommunityIcons name="check-circle" size={56} color={colors.success} />
          <Text style={{ fontSize: 16, fontWeight: '800', textAlign: 'center', color: colors.text }}>{done}</Text>
          <Button title={t('ls.mine')} icon="format-list-bulleted" onPress={() => router.replace({ pathname: '/sell', params: { tab: 'mine' } })} />
          {isRent && <Button title={t('tab.rent')} icon="bicycle-electric" variant="outline" onPress={() => router.replace('/rent')} />}
        </Card>
      </View>
    );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        <Stack.Screen options={{ title: isRent ? t('pr.newTitle') : t('ls.new') }} />
        {isRent && plan && (
          <Card style={[{ gap: 8 }, limitHit && { borderWidth: 1.5, borderColor: '#F59E0B', backgroundColor: '#FFFBEB' }]}>
            <Text style={{ fontWeight: '800', color: colors.text }}>
              🚲 Велосипеддериңиз: {plan.used} / {plan.limit} {plan.paidSlots ? `(${plan.freeBikes} акысыз + ${plan.paidSlots} кошумча)` : '(акысыз)'}
            </Text>
            {limitHit && <Text style={{ color: colors.text, lineHeight: 20 }}>Орун калган жок. Кошумча велосипед кошуу үчүн орун алыңыз: бирөөнө айына {plan.monthPrice} сом же жылына {plan.yearPrice} сом.</Text>}
            {limitHit && <Button title="Кошумча орун алуу" icon="plus-circle" onPress={() => router.push('/partner')} />}
          </Card>
        )}
        <Card style={{ gap: 10 }}>
          <Text style={styles.h}>{t('ls.photos')}</Text>
          <View style={styles.thumbs}>
            {photos.map((p, i) => (
              <View key={p.uri + i}>
                <Image source={{ uri: p.base64 ? `data:${p.mime};base64,${p.base64}` : p.uri }} style={styles.thumb} />
                <Pressable style={styles.remove} onPress={() => setPhotos((x) => x.filter((_, k) => k !== i))} hitSlop={6} accessibilityRole="button">
                  <MaterialCommunityIcons name="close" size={14} color="#fff" />
                </Pressable>
              </View>
            ))}
          </View>
          {photos.length < MAX_PHOTOS && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title={t('ls.addPhoto')} icon="image-multiple" variant="outline" onPress={addPhotos} style={{ flex: 1 }} />
              {Platform.OS !== 'web' && <Button title={t('ls.camera')} icon="camera" variant="outline" onPress={shoot} style={{ flex: 1 }} />}
            </View>
          )}
        </Card>

        <Card style={{ gap: 10 }}>
          <Text style={styles.h}>{t('ls.video')}</Text>
          {video ? (
            <View style={styles.videoRow}>
              <MaterialCommunityIcons name="filmstrip" size={24} color={colors.primary} />
              <Text style={{ flex: 1, color: colors.text, fontWeight: '700' }}>
                {t('ls.videoAdded')}
                {video.duration && video.duration >= 1000 ? ` · ${Math.round(video.duration / 1000)} сек` : ''}
              </Text>
              <Pressable onPress={() => setVideo(null)} hitSlop={8} accessibilityRole="button">
                <MaterialCommunityIcons name="delete-outline" size={22} color={colors.danger} />
              </Pressable>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title={t('ls.videoPick')} icon="video-box" variant="outline" onPress={() => addVideo(false)} style={{ flex: 1 }} />
              {Platform.OS !== 'web' && <Button title={t('ls.videoShoot')} icon="video" variant="outline" onPress={() => addVideo(true)} style={{ flex: 1 }} />}
            </View>
          )}
        </Card>

        <Card style={{ gap: 12 }}>
          <Field label={t('ls.name')} value={title} onChangeText={setTitle} maxLength={80} />
          <Field label={isRent ? t('pr.price') : t('ls.price')} value={price} onChangeText={(v) => setPrice(v.replace(/[^\d ]/g, ''))} keyboardType="number-pad" placeholder={isRent ? '500' : '45 000'} />
          {isRent && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['day', 'week', 'month'] as const).map((p) => (
                <Chip key={p} label={t(`pr.p.${p}`)} active={period === p} onPress={() => setPeriod(p)} />
              ))}
            </View>
          )}
          <Field label={isRent ? t('pr.desc') : t('ls.desc')} value={desc} onChangeText={setDesc} multiline maxLength={1500} />
          <Field label={t('ls.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+996 700 123 456" />
        </Card>

        <Card style={{ gap: 10 }}>
          <CityPicker value={city} onChange={setCity} rent={isRent} />
        </Card>

        {isRent && (
          <Card style={{ gap: 10 }}>
            <Text style={styles.h}>{t('pk.placeTitle')}</Text>
            <PlaceEditor value={place} onChange={setPlace} />
          </Card>
        )}

        {isRent && (
          <Card style={{ gap: 10 }}>
            <Text style={styles.h}>{t('gps.title')}</Text>
            <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18 }}>{t('gps.hint')}</Text>
            <Field label={t('gps.label')} value={gps} onChangeText={setGps} placeholder={t('gps.ph')} keyboardType="phone-pad" maxLength={40} />
            <Pressable style={styles.ack} onPress={() => setGpsAck((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: gpsAck }}>
              <MaterialCommunityIcons name={gpsAck ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={gpsAck ? colors.success : colors.muted} />
              <Text style={{ flex: 1, color: colors.text, lineHeight: 20 }}>{t('gps.ack')}</Text>
            </Pressable>
            <Text style={styles.warn}>{t('gps.warn')}</Text>
          </Card>
        )}

        <View style={styles.info}>
          <MaterialCommunityIcons name={fee ? 'cash' : 'gift-outline'} size={20} color="#14532D" />
          <Text style={{ flex: 1, color: '#14532D', lineHeight: 20 }}>
            {fee ? t('ls.feePaid', { v: String(fee) }) + (balance !== null ? ` (${fmtSom(balance)})` : '') : t('ls.feeFree')}
            {(isRent ? cfg?.rentModeration : cfg?.moderation) ? `\n${t('ls.moderation')}` : ''}
          </Text>
        </View>
        {!!fee && balance !== null && balance < fee && <Button title={t('w.title')} icon="wallet-plus" variant="outline" onPress={() => router.push('/wallet')} />}

        {error && <Text style={{ color: colors.danger, fontWeight: '700' }}>{error}</Text>}
        {busy ? (
          <View style={{ alignItems: 'center', gap: 8, paddingVertical: 8 }}>
            <ActivityIndicator color={colors.primary} />
            <Text style={{ color: colors.muted }}>{busy}</Text>
          </View>
        ) : (
          <Button title={isRent ? t('pr.newTitle') : t('ls.submit')} icon="send" disabled={!valid} onPress={submit} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 15, fontWeight: '800', color: colors.text },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 76, height: 76, borderRadius: 12, backgroundColor: colors.bg },
  remove: { position: 'absolute', right: -6, top: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  videoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.bg, borderRadius: radius.md, padding: 12 },
  ack: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  warn: { color: '#991B1B', backgroundColor: '#FEF2F2', borderRadius: radius.md, padding: 10, fontSize: 13, lineHeight: 19, fontWeight: '700', overflow: 'hidden' },
  info: { flexDirection: 'row', gap: 8, backgroundColor: '#ECFDF5', borderRadius: radius.md, padding: 12, borderWidth: 1, borderColor: '#BBF7D0' },
});
