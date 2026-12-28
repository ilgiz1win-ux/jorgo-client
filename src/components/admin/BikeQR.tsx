import { create } from 'qrcode/lib/core/qrcode';
import { useMemo } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { RentalBike } from '../../data/rentals';
import { Equipment } from '../../lib/contentApi';
import { BIKE_IMAGE } from '../BikeRide';
import { Button } from '../ui';

// Ар бир ижара велосипединин QR коду (велосипедге жабыштырылат): «Jorgoarenda» брендинде,
// ортосунда велосипед белгиси. Батареяларга — өзүнчө кичине наклейка. Окуу — админ панелдеги «QR сканер» аркылуу гана.

const DARK = '#0B3D1E'; // QR чекиттери — кочкул жашыл (камера жакшы окуйт)
const GREEN = '#15803D';
const LIME = '#8BC34A';

// QR ичинде велосипеддин коду гана — кадимки камера окуса маалымат чыкпайт.
// Маалыматты админ панелдеги сканер гана көрсөтөт (базадан, админге гана).
const QR_PREFIX = 'JORGOARENDA:BIKE:';
export const bikeQrText = (b: RentalBike, _e?: Equipment): string => QR_PREFIX + b.id;
// Батареянын QR'и: батареянын номери гана (мисалы B-007)
const BAT_PREFIX = 'JORGOARENDA:BAT:';
export const batteryQrText = (no: string): string => BAT_PREFIX + no.trim().toUpperCase();

// Өнөктөштүн велосипеди (жарыя): жарыянын ID'си гана
const PARTNER_PREFIX = 'JORGOARENDA:PBIKE:';
export const partnerQrText = (listingId: string): string => PARTNER_PREFIX + listingId;

export type QrTarget = { kind: 'bike' | 'battery' | 'partner'; id: string };
export const parseQr = (s: string): QrTarget | null => {
  const t = s.trim();
  const u = t.toUpperCase();
  if (u.startsWith(PARTNER_PREFIX)) return t.slice(PARTNER_PREFIX.length).trim() ? { kind: 'partner', id: t.slice(PARTNER_PREFIX.length).trim().toLowerCase() } : null;
  if (u.startsWith(QR_PREFIX)) return t.slice(QR_PREFIX.length).trim() ? { kind: 'bike', id: t.slice(QR_PREFIX.length).trim() } : null;
  if (u.startsWith(BAT_PREFIX)) return u.slice(BAT_PREFIX.length).trim() ? { kind: 'battery', id: u.slice(BAT_PREFIX.length).trim() } : null;
  return null;
};
export const parseBikeQr = (s: string): string | null => {
  const r = parseQr(s);
  return r?.kind === 'bike' ? r.id : null;
};

// H деңгээли: 30% бузулса да окулат — ортосуна белги коюуга болот
const matrix = (text: string) => {
  const m = create(text, { errorCorrectionLevel: 'H' }).modules;
  return Array.from({ length: m.size }, (_, r) => Array.from({ length: m.size }, (_, c) => !!m.get(r, c)));
};

const LOGO_PART = 0.2; // белги QR'дин 20% туурасы (H деңгээлинде коопсуз)

// Тегерек бурчтуу «көз» (бурчтагы чоң чарчылар) — бренддик көрүнүш
const isEye = (n: number, r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);

function svgFor(text: string, logoUri?: string) {
  const rows = matrix(text);
  const n = rows.length;
  const hole = Math.ceil(n * LOGO_PART) | 1;
  const h0 = (n - hole) / 2;
  let dots = '';
  rows.forEach((row, r) =>
    row.forEach((on, c) => {
      if (!on || isEye(n, r, c)) return;
      if (logoUri && r >= h0 && r < h0 + hole && c >= h0 && c < h0 + hole) return;
      dots += `<rect x="${c}" y="${r}" width="1.02" height="1.02" rx="0.12"/>`;
    }),
  );
  const eye = (x: number, y: number) =>
    `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.8" fill="none" stroke="${DARK}" stroke-width="1"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.9" fill="${GREEN}"/>`;
  const logo = logoUri
    ? `<rect x="${h0 - 0.4}" y="${h0 - 0.4}" width="${hole + 0.8}" height="${hole + 0.8}" rx="1.6" fill="#fff"/><image href="${logoUri}" x="${h0}" y="${h0 + hole * 0.18}" width="${hole}" height="${hole * 0.64}" preserveAspectRatio="xMidYMid meet"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="geometricPrecision"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><g fill="${DARK}">${dots}</g>${eye(0, 0)}${eye(n - 7, 0)}${eye(0, n - 7)}${logo}</svg>`;
}

const bikeUri = () => {
  const src = Image.resolveAssetSource?.(BIKE_IMAGE)?.uri ?? (BIKE_IMAGE as { uri?: string })?.uri ?? (BIKE_IMAGE as unknown as string);
  return typeof window !== 'undefined' && src ? new URL(src, window.location.href).href : src;
};

// Колдонмодо көрсөтүү: тилкелер View менен, ортосунда велосипед белгиси
export function QRView({ text, size = 240 }: { text: string; size?: number }) {
  const rows = useMemo(() => matrix(text), [text]);
  const n = rows.length;
  const cell = size / n;
  const hole = Math.ceil(n * LOGO_PART) | 1;
  const h0 = (n - hole) / 2;
  return (
    <View style={{ width: size, height: size, backgroundColor: '#fff' }}>
      {rows.map((row, r) => {
        const runs: { x: number; w: number }[] = [];
        row.forEach((on, c) => {
          if (!on || (r >= h0 && r < h0 + hole && c >= h0 && c < h0 + hole)) return;
          const last = runs[runs.length - 1];
          if (last && last.x + last.w === c) last.w++;
          else runs.push({ x: c, w: 1 });
        });
        return (
          <View key={r} style={{ height: cell }}>
            {runs.map((s) => (
              <View key={s.x} style={{ position: 'absolute', left: s.x * cell, width: s.w * cell + 0.3, height: cell + 0.3, backgroundColor: DARK }} />
            ))}
          </View>
        );
      })}
      <View style={[styles.logo, { left: (h0 - 0.4) * cell, top: (h0 - 0.4) * cell, width: (hole + 0.8) * cell, height: (hole + 0.8) * cell, borderRadius: cell * 1.6 }]}>
        <Image source={BIKE_IMAGE} style={{ width: '100%', height: '64%' }} resizeMode="contain" />
      </View>
    </View>
  );
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

type Sticker = { text: string; title: string; sub: string; tag: string; small?: boolean };

// Вебде: наклейкаларды басып чыгаруу (велосипед — чоң, батарея — кичине; бир баракка бир нечеси)
function printStickers(list: Sticker[]) {
  const w = window.open('', '_blank');
  if (!w) return;
  const logo = bikeUri();
  const one = (k: Sticker) =>
    `<div class="s${k.small ? ' sm' : ''}"><div class="top"><div class="brand">Jorgo<span>arenda</span></div><div class="tag">${esc(k.tag)}</div></div><div class="qr">${svgFor(k.text, logo)}</div><div class="name">${esc(k.title)}</div><div class="id">${esc(k.sub)}</div><div class="bot">Jorgo Eco Service · ижара</div></div>`;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Jorgoarenda · QR</title>
<style>
@page{margin:10mm}
body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;display:flex;flex-wrap:wrap;gap:18px;justify-content:center;align-items:flex-start;padding:20px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.s{width:340px;border-radius:28px;overflow:hidden;background:#fff;border:3px solid ${GREEN};break-inside:avoid}
.top{background:linear-gradient(135deg,${DARK},${GREEN});color:#fff;text-align:center;padding:16px 12px 14px}
.brand{font-size:38px;font-weight:900;letter-spacing:.5px;line-height:1}
.brand span{color:${LIME}}
.tag{font-size:13px;opacity:.9;margin-top:6px;letter-spacing:2px;text-transform:uppercase}
.qr{padding:16px 22px 6px}.qr svg{width:100%;height:auto;display:block}
.name{font-size:20px;font-weight:800;text-align:center;color:#111;padding:4px 14px 0}
.id{font-size:13px;text-align:center;color:#555;padding:2px 8px 12px}
.bot{background:${LIME};color:${DARK};text-align:center;font-weight:800;font-size:14px;padding:9px}
.sm{width:210px;border-radius:20px;border-width:2px}.sm .top{padding:10px 8px 8px}.sm .brand{font-size:24px}.sm .tag{font-size:10px;margin-top:3px}
.sm .qr{padding:10px 14px 4px}.sm .name{font-size:22px}.sm .id{font-size:11px;padding-bottom:8px}.sm .bot{font-size:10px;padding:6px}
</style></head><body>${list.map(one).join('')}<script>window.onload=function(){setTimeout(function(){print()},400)}</script></body></html>`);
  w.document.close();
}

function StickerView({ k }: { k: Sticker }) {
  const sm = !!k.small;
  return (
    <View style={[styles.sticker, sm && styles.stickerSm]}>
      <View style={[styles.top, sm && { paddingVertical: 8 }]}>
        <Text style={[styles.brand, sm && { fontSize: 22 }]}>
          Jorgo<Text style={{ color: LIME }}>arenda</Text>
        </Text>
        <Text style={[styles.tag, sm && { fontSize: 9 }]}>{k.tag.toUpperCase()}</Text>
      </View>
      <View style={{ padding: sm ? 10 : 16, paddingBottom: 6, alignItems: 'center' }}>
        <QRView text={k.text} size={sm ? 150 : 240} />
      </View>
      <Text style={[styles.name, sm && { fontSize: 20 }]}>{k.title}</Text>
      <Text style={styles.id}>{k.sub}</Text>
      <View style={[styles.bot, sm && { paddingVertical: 5 }]}>
        <Text style={[styles.botText, sm && { fontSize: 10 }]}>Jorgo Eco Service · ижара</Text>
      </View>
    </View>
  );
}

export const batteryNumbers = (e?: Equipment) => [e?.battery1No, e?.battery2No].map((x) => (x ?? '').trim()).filter(Boolean);

export function BikeQRCard({ bike, equipment }: { bike: RentalBike; equipment?: Equipment }) {
  const bikeSticker: Sticker = { text: bikeQrText(bike, equipment), title: bike.name, sub: `ID: ${bike.id}`, tag: 'Электровелосипед ижарасы' };
  const bats: Sticker[] = batteryNumbers(equipment).map((no) => ({ text: batteryQrText(no), title: no.toUpperCase(), sub: 'Электровелосипед батареясы', tag: 'Батарея', small: true }));
  const web = Platform.OS === 'web';
  return (
    <View style={{ alignItems: 'center', gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center', alignItems: 'flex-start' }}>
        <StickerView k={bikeSticker} />
        {bats.map((b) => (
          <StickerView key={b.text} k={b} />
        ))}
      </View>
      {bats.length === 0 && <Text style={styles.hint}>Батареялардын QR'и чыгышы үчүн велосипедди өзгөртүп (✎), батареялардын номерин жазыңыз.</Text>}
      <Text style={styles.hint}>Бул QR'лерди админ панелдеги «QR сканер» гана окуйт. Кадимки камера окуса эч маалымат чыкпайт.</Text>
      {web && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
          <Button title="Велосипеддики" icon="printer" variant="outline" onPress={() => printStickers([bikeSticker])} />
          {bats.length > 0 && <Button title="Батареяларды" icon="printer" variant="outline" onPress={() => printStickers(bats)} />}
          {bats.length > 0 && <Button title="Баарын басып чыгаруу" icon="printer" onPress={() => printStickers([bikeSticker, ...bats])} />}
        </View>
      )}
    </View>
  );
}

// Өнөктөштүн велосипединин стикери (ремонт жана текшерүү үчүн)
export function PartnerBikeQRCard({ listingId, title }: { listingId: string; title: string }) {
  const k: Sticker = { text: partnerQrText(listingId), title, sub: `Өнөктөш · ${listingId.slice(0, 8)}`, tag: 'Электровелосипед ижарасы' };
  return (
    <View style={{ alignItems: 'center', gap: 10 }}>
      <StickerView k={k} />
      <Text style={styles.hint}>Велосипедге чаптаңыз. Точкада ремонттогондо ушул QR скандалат.</Text>
      {Platform.OS === 'web' && <Button title="Басып чыгаруу" icon="printer" variant="outline" onPress={() => printStickers([k])} />}
    </View>
  );
}

const styles = StyleSheet.create({
  sticker: { width: 300, borderRadius: 26, overflow: 'hidden', backgroundColor: '#fff', borderWidth: 3, borderColor: GREEN },
  stickerSm: { width: 190, borderRadius: 18, borderWidth: 2 },
  top: { backgroundColor: DARK, alignItems: 'center', paddingVertical: 14, gap: 4 },
  brand: { fontSize: 34, fontWeight: '900', color: '#fff', letterSpacing: 0.5 },
  tag: { fontSize: 11, color: 'rgba(255,255,255,0.9)', letterSpacing: 2 },
  logo: { position: 'absolute', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', padding: 3 },
  name: { fontSize: 18, fontWeight: '800', color: '#111', textAlign: 'center', paddingHorizontal: 12 },
  id: { fontSize: 12, color: '#555', textAlign: 'center', paddingTop: 2, paddingBottom: 10 },
  bot: { backgroundColor: LIME, paddingVertical: 8, alignItems: 'center' },
  botText: { color: DARK, fontWeight: '800', fontSize: 13 },
  hint: { fontSize: 12, color: '#64748B', textAlign: 'center', lineHeight: 17, maxWidth: 420 },
});
