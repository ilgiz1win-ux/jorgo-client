import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../config/theme';
import { docsReady, useAccount } from '../../context/AccountContext';
import { TKey, useT } from '../../i18n';
import { openWhatsApp } from '../../lib/format';
import { dailyOf, fetchListingGps, Listing, setListingStatus, updateListingGps } from '../../lib/listings';
import { fmtSom } from '../../lib/wallet';
import { getLocationOnce } from '../../lib/rentRequests';
import { Booking, bookListing, fetchListingBookings, fetchMyBooking, getPlace, googleMapsLink, hasPlace, Place, savePlace, setBookingStatus, twoGisLink } from '../../lib/rentPickup';
import { Button, Card, Field } from '../ui';
import { formatPrice } from '../../lib/format';
import { fetchOwnerPayMode } from '../../lib/partnerPlans';
import { DirectPayBadge, OwnerPayments, RenterDirectPay } from './DirectPay';

const confirm = (text: string, yes: string, no: string): Promise<boolean> => {
  if (Platform.OS === 'web') return Promise.resolve(typeof window !== 'undefined' && window.confirm(text));
  return new Promise((resolve) =>
    Alert.alert('', text, [
      { text: no, style: 'cancel', onPress: () => resolve(false) },
      { text: yes, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
};
const digits = (p: string) => {
  const d = p.replace(/\D/g, '');
  return d.length === 9 ? `996${d}` : d.startsWith('0') ? `996${d.slice(1)}` : d;
};
const call = (phone: string) => Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => {});

// Дарек + «жайгашкан жеримди кошуу» (жарыя берүүдө жана ээсинин барагында)
export function PlaceEditor({ value, onChange }: { value: Place; onChange: (p: Place) => void }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState(false);
  const hasLoc = value.lat != null && value.lng != null;
  return (
    <View style={{ gap: 10 }}>
      <Field label={t('pk.address')} value={value.address} onChangeText={(address) => onChange({ ...value, address })} placeholder={t('pk.addressPh')} maxLength={200} />
      {hasLoc ? (
        <View style={styles.locRow}>
          <MaterialCommunityIcons name="map-marker-check" size={22} color={colors.success} />
          <Text style={{ flex: 1, color: colors.text, fontWeight: '700' }}>{t('pk.locAdded')}</Text>
          <Pressable onPress={() => Linking.openURL(twoGisLink(value)).catch(() => {})} hitSlop={6} accessibilityRole="link">
            <Text style={{ color: colors.primary, fontWeight: '800' }}>2GIS</Text>
          </Pressable>
          <Pressable onPress={() => onChange({ address: value.address })} hitSlop={8} accessibilityRole="button">
            <MaterialCommunityIcons name="close-circle" size={22} color={colors.muted} />
          </Pressable>
        </View>
      ) : busy ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <Button
          title={t('pk.useLoc')}
          icon="crosshairs-gps"
          variant="outline"
          onPress={async () => {
            setBusy(true);
            setFail(false);
            const loc = await getLocationOnce();
            setBusy(false);
            if (!loc) return setFail(true);
            onChange({ ...value, lat: Math.round(loc.lat * 1e6) / 1e6, lng: Math.round(loc.lng * 1e6) / 1e6 });
          }}
        />
      )}
      {fail && <Text style={{ color: colors.danger, fontSize: 13 }}>{t('pk.locFail')}</Text>}
      <Text style={{ color: colors.muted, fontSize: 12.5 }}>🔒 {t('pk.placeHint')}</Text>
    </View>
  );
}

function MapButtons({ place }: { place: Place }) {
  const { t } = useT();
  return (
    <View style={{ gap: 8 }}>
      {!!place.address.trim() && (
        <View style={styles.addr}>
          <MaterialCommunityIcons name="map-marker" size={22} color={colors.primary} />
          <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.text }}>{place.address}</Text>
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable style={[styles.map, { backgroundColor: '#16A34A' }]} onPress={() => Linking.openURL(twoGisLink(place)).catch(() => {})} accessibilityRole="link">
          <MaterialCommunityIcons name="map-search" size={20} color="#fff" />
          <Text style={styles.mapText}>{t('pk.open2gis')}</Text>
        </Pressable>
        <Pressable style={[styles.map, { backgroundColor: '#2563EB' }]} onPress={() => Linking.openURL(googleMapsLink(place)).catch(() => {})} accessibilityRole="link">
          <MaterialCommunityIcons name="google-maps" size={20} color="#fff" />
          <Text style={styles.mapText}>{t('pk.openGmaps')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

// Кардар: «Ижарага алам» → дарек + карта → көрүп жакпаса баш тартуу
export function RenterPanel({ listing }: { listing: Listing }) {
  const { t } = useT();
  const { profile } = useAccount();
  const [booking, setBooking] = useState<Booking | null | undefined>(undefined);
  const [place, setPlace] = useState<Place | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Ээси «түз төлөм» тандаса — кардар партнерге өзү төлөйт
  const [direct, setDirect] = useState(false);
  useEffect(() => {
    fetchOwnerPayMode(listing.userId).then((m) => setDirect(m === 'direct')).catch(() => {});
  }, [listing.userId]);

  const load = useCallback(async () => {
    if (!profile) return setBooking(null);
    const b = await fetchMyBooking(listing.id, profile.id).catch(() => null);
    setBooking(b);
    if (b && (b.status === 'requested' || b.status === 'taken')) setPlace(await getPlace(listing.id).catch(() => null));
  }, [listing.id, profile]);
  useEffect(() => {
    load();
  }, [load]);

  // Jorgo'нун ижарасындагыдай: кирүү → паспорт / селфи / туугандар → брондоо
  const book = async () => {
    if (!profile || !docsReady(profile)) return router.push({ pathname: '/sell/rent/[id]', params: { id: listing.id } });
    setBusy(true);
    setErr(null);
    const r = await bookListing(listing.id, { name: profile.fullName ?? '', phone: profile.phone ?? '' });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'login' || r.error === 'docs') return router.push({ pathname: '/sell/rent/[id]', params: { id: listing.id } });
      return setErr(r.error === 'balance' ? t('pk.errBal', { m: fmtSom(dailyOf(listing) * 7) }) : r.error === 'not_available' ? t('pk.errBusy') : r.error === 'too_many' ? t('pk.errMany') : r.error === 'blocked' ? t('checkout.blocked') : r.error === 'disabled' ? t('sec.off.rent') : t('chat.error'));
    }
    load();
  };

  const contact = (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Button title={t('ls.call')} icon="phone" variant="outline" onPress={() => call(listing.phone)} style={{ flex: 1 }} />
      <Button title="WhatsApp" icon="whatsapp" variant="whatsapp" onPress={() => openWhatsApp(t('pr.waMsg', { t: listing.title }), digits(listing.phone)).catch(() => {})} style={{ flex: 1 }} />
    </View>
  );

  if (booking === undefined) return <ActivityIndicator color={colors.primary} />;
  const open = booking && (booking.status === 'requested' || booking.status === 'taken');

  if (!open) {
    if (listing.status !== 'active') return booking?.status === 'returned' ? <Text style={styles.muted}>{t('pk.bst.returned')}</Text> : null;
    return (
      <View style={{ gap: 10 }}>
        {booking?.status === 'refused' && <Text style={styles.muted}>{t('pk.refused')}</Text>}
        {booking?.status === 'cancelled' && <Text style={styles.muted}>{t('pk.cancelled')}</Text>}
        {busy ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <Button title={booking ? t('pk.again') : t('pk.book')} icon="key-variant" onPress={book} />
        )}
        <Text style={styles.muted}>{t('pk.bookSub')}</Text>
        {direct ? <DirectPayBadge /> : <Text style={styles.price}>{t('pk.priceInfo', { p: fmtSom(dailyOf(listing)), m: fmtSom(dailyOf(listing) * 7) })}</Text>}
        {!!err && <Text style={{ color: colors.danger, fontWeight: '700' }}>{err}</Text>}
        {!!err && err === t('pk.errBal', { m: fmtSom(dailyOf(listing) * 7) }) && <Button title={t('w.title')} icon="wallet-plus" variant="outline" onPress={() => router.push('/wallet')} />}
      </View>
    );
  }

  return (
    <Card style={{ gap: 12, borderWidth: 1.5, borderColor: '#BBF7D0', backgroundColor: '#F0FDF4' }}>
      {booking.status === 'taken' ? (
        <>
          <Text style={styles.h}>{t('pk.taken')}</Text>
          {booking.payMode !== 'direct' && <Text style={{ color: '#14532D', lineHeight: 20 }}>{t('pk.rentStarted', { p: fmtSom(booking.dailyPrice ?? dailyOf(listing)) })}</Text>}
        </>
      ) : hasPlace(place) ? (
        <Text style={styles.h}>{t('pk.booked')}</Text>
      ) : (
        <Text style={[styles.h, { fontSize: 15 }]}>{t('pk.waitPlace')}</Text>
      )}
      {hasPlace(place) && <MapButtons place={place} />}
      {contact}
      {booking.payMode === 'direct' && <RenterDirectPay booking={booking} />}
      {booking.status === 'requested' && (
        <>
          <Text style={{ color: '#14532D', lineHeight: 20 }}>👀 {t('pk.refuseInfo')}</Text>
          {busy ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Button
              title={t('pk.refuse')}
              icon="close"
              variant="outline"
              onPress={async () => {
                if (!(await confirm(t('pk.refuseConfirm'), t('acc.yes'), t('acc.cancel')))) return;
                setBusy(true);
                await setBookingStatus(booking.id, 'refused').catch(() => {});
                setBusy(false);
                setPlace(null);
                load();
              }}
            />
          )}
        </>
      )}
    </Card>
  );
}

// Ээси: алып кетүүчү жер (өзгөртүү) + ким брондоду
export function OwnerPanel({ listing, onChanged, onRenting }: { listing: Listing; onChanged: () => void; onRenting?: (renting: boolean) => void }) {
  const { t } = useT();
  const [place, setPlaceState] = useState<Place>({ address: '' });
  const [saved, setSaved] = useState<Place | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [list, setList] = useState<Booking[] | null>(null);
  const [gps, setGps] = useState<string | null>(null);
  const [gpsEdit, setGpsEdit] = useState<string | null>(null);
  const [gpsMsg, setGpsMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchListingBookings(listing.id)
      .then((l) => {
        setList(l);
        onRenting?.(l.some((b) => b.status === 'taken'));
      })
      .catch(() => setList([]));
  }, [listing.id, onRenting]);
  useEffect(() => {
    getPlace(listing.id)
      .then((p) => {
        if (p) setPlaceState(p);
        setSaved(p);
      })
      .catch(() => {});
    fetchListingGps(listing.id).then(setGps).catch(() => {});
    load();
  }, [listing.id, load]);

  const dirty = JSON.stringify(place) !== JSON.stringify(saved ?? { address: '' });
  const [actErr, setActErr] = useState<string | null>(null);
  const act = async (id: string, s: 'taken' | 'cancelled' | 'returned') => {
    setActErr(null);
    if (s === 'returned' && !(await confirm(t('pk.returnConfirm'), t('acc.yes'), t('acc.cancel')))) return;
    try {
      await setBookingStatus(id, s);
      if (s === 'taken') await setListingStatus(listing.id, 'sold').catch(() => {});
      if (s === 'returned') await setListingStatus(listing.id, 'active').catch(() => {});
    } catch (e) {
      setActErr(e instanceof Error && e.message === 'customer_low_balance' ? t('pk.errCustBal') : t('chat.error'));
    }
    load();
    onChanged();
  };

  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 10 }}>
        <Text style={styles.h}>{t('pk.placeTitle')}</Text>
        {!hasPlace(saved) && <Text style={{ color: colors.danger, fontWeight: '700' }}>{t('pk.needPlace')}</Text>}
        <PlaceEditor value={place} onChange={(p) => { setPlaceState(p); setMsg(null); }} />
        {dirty && hasPlace(place) && (
          <Button
            title={t('pk.save')}
            icon="content-save"
            onPress={async () => {
              try {
                await savePlace(listing.id, place);
                setSaved(place);
                setMsg(t('pk.saved'));
              } catch {
                setMsg(t('chat.error'));
              }
            }}
          />
        )}
        {!!msg && <Text style={{ color: msg === t('pk.saved') ? colors.success : colors.danger, fontWeight: '700' }}>{msg}</Text>}
      </Card>

      {gps !== null && (
        <Card style={{ gap: 8 }}>
          <Text style={styles.muted}>{t('gps.your')}</Text>
          {gpsEdit === null ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.h, { fontSize: 18, flex: 1 }]}>{gps}</Text>
              <Pressable onPress={() => { setGpsEdit(gps); setGpsMsg(null); }} accessibilityRole="button">
                <Text style={{ color: colors.primary, fontWeight: '800' }}>✏️ {t('gps.change')}</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <Field label={t('gps.label')} value={gpsEdit} onChangeText={setGpsEdit} placeholder={t('gps.ph')} keyboardType="phone-pad" maxLength={40} />
              <Text style={{ color: '#991B1B', fontSize: 12.5, fontWeight: '700' }}>{t('gps.warn')}</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  title={t('pk.save')}
                  icon="content-save"
                  disabled={gpsEdit.replace(/\D/g, '').length < 5}
                  style={{ flex: 1 }}
                  onPress={async () => {
                    try {
                      await updateListingGps(listing.id, gpsEdit);
                      setGps(gpsEdit.trim());
                      setGpsEdit(null);
                      setGpsMsg(t('pk.saved'));
                    } catch {
                      setGpsMsg(t('gps.err'));
                    }
                  }}
                />
                <Button title={t('acc.cancel')} variant="outline" style={{ flex: 1 }} onPress={() => setGpsEdit(null)} />
              </View>
            </>
          )}
          {!!gpsMsg && <Text style={{ color: gpsMsg === t('pk.saved') ? colors.success : colors.danger, fontWeight: '700' }}>{gpsMsg}</Text>}
        </Card>
      )}

      <Button title={t('pe.title')} icon="cash-multiple" variant="outline" onPress={() => router.push('/partner')} />

      <Card style={{ gap: 10 }}>
        <Text style={styles.h}>{t('pk.reqs')}</Text>
        {list === null ? (
          <ActivityIndicator color={colors.primary} />
        ) : list.length === 0 ? (
          <Text style={styles.muted}>{t('pk.noReqs')}</Text>
        ) : (
          list.map((b) => (
            <View key={b.id} style={styles.req}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <MaterialCommunityIcons name="account" size={22} color={colors.primary} />
                <Text style={{ flex: 1, fontWeight: '800', color: colors.text }}>{b.customerName || '—'}</Text>
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.muted }}>{t(`pk.bst.${b.status}` as TKey)}</Text>
              </View>
              {!!b.customerPhone && (b.status === 'requested' || b.status === 'taken') && (
                <Pressable onPress={() => call(b.customerPhone)} accessibilityRole="link">
                  <Text style={{ color: colors.primary, fontWeight: '800' }}>📞 {b.customerPhone}</Text>
                </Pressable>
              )}
              {!!b.note && <Text style={styles.muted}>«{b.note}»</Text>}
              {b.payMode === 'direct' && b.status !== 'refused' && b.status !== 'cancelled' && <OwnerPayments bookingId={b.id} />}
              {b.status === 'taken' && b.startedAt && b.payMode !== 'direct' && (
                <Text style={styles.muted}>{t('pk.since', { d: new Date(b.startedAt).toLocaleDateString('ru-RU'), n: String(b.chargedDays), p: formatPrice(b.dailyPrice ?? 0) })}</Text>
              )}
              {b.status === 'taken' && <Button title={t('pk.returned')} variant="outline" onPress={() => act(b.id, 'returned')} />}
              {b.status === 'requested' && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button title={t('pk.give')} onPress={() => act(b.id, 'taken')} style={{ flex: 1 }} />
                  <Button title={t('pk.cancel')} variant="outline" onPress={() => act(b.id, 'cancelled')} style={{ flex: 1 }} />
                </View>
              )}
            </View>
          ))
        )}
        {!!actErr && <Text style={{ color: colors.danger, fontWeight: '700' }}>{actErr}</Text>}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 16, fontWeight: '900', color: colors.text },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F0FDF4', borderRadius: radius.md, padding: 12, borderWidth: 1, borderColor: '#BBF7D0' },
  addr: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: radius.md, padding: 12 },
  map: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radius.md, paddingVertical: 13 },
  mapText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  price: { color: '#1E3A8A', backgroundColor: '#EFF6FF', borderRadius: radius.md, padding: 10, fontSize: 13, lineHeight: 19, overflow: 'hidden' },
  req: { gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
});
