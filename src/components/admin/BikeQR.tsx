import { create } from 'qrcode/lib/core/qrcode';
import { useMemo } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { RentalBike } from '../../data/rentals';
import { Equipment } from '../../lib/contentApi';
import { formatPrice } from '../../lib/format';
import { BIKE_IMAGE } from '../BikeRide';
import { Button } from '../ui';

// Ар бир ижара велосипединин QR коду (велосипедге жабыштырылат): «Jorgoarenda» брендинде,
// ортосунда велосипед белгиси. Ичинде велосипеддин бардык маалыматы — камера интернетсиз окуйт.

const DARK = '#0B3D1E'; // QR чекиттери — кочкул жашыл (камера жакшы окуйт)
const GREEN = '#15803D';
const LIME = '#8BC34A';

export function bikeQrText(b: RentalBike, e?: Equipment): string {
  const lines = [
    'Jorgoarenda — электровелосипед ижарасы',
    `Аталышы: ${b.name}`,
    `ID: ${b.id}`,
    `Абалы: ${b.available ? 'Бош' : 'Ижарада'}`,
    b.priceWeek ? `Жумасына: ${formatPrice(b.priceWeek)}` : '',
    b.priceMonth ? `Айына: ${formatPrice(b.priceMonth)}` : '',
    b.deposit ? `Күрөө: ${formatPrice(b.deposit)}` : '',
    e?.gpsNo ? `GPS: ${e.gpsNo}` : '',
    e?.battery1No ? `1-батарея: ${e.battery1No}` : '',
    e?.battery2No ? `2-батарея: ${e.battery2No}` : '',
    ...(b.specs ?? []).map(([k, v]) => `${k}: ${v}`),
    b.description ? `Сүрөттөмө: ${b.description.slice(0, 250)}` : '',
  ];
  return lines.filter(Boolean).join('\n').slice(0, 1000);
}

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

// Вебде: велосипедге жабыштыруучу наклейканы басып чыгаруу
function printSticker(b: RentalBike, text: string) {
  const w = window.open('', '_blank');
  if (!w) return;
  const svg = svgFor(text, bikeUri());
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Jorgoarenda · ${esc(b.name)}</title>
<style>
@page{margin:10mm}
body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;display:flex;justify-content:center;padding:20px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.s{width:340px;border-radius:28px;overflow:hidden;background:#fff;border:3px solid ${GREEN};box-shadow:0 6px 24px rgba(0,0,0,.12)}
.top{background:linear-gradient(135deg,${DARK},${GREEN});color:#fff;text-align:center;padding:16px 12px 14px}
.brand{font-size:38px;font-weight:900;letter-spacing:.5px;line-height:1}
.brand span{color:${LIME}}
.tag{font-size:13px;opacity:.9;margin-top:6px;letter-spacing:2px;text-transform:uppercase}
.qr{padding:16px 22px 6px}.qr svg{width:100%;height:auto;display:block}
.name{font-size:20px;font-weight:800;text-align:center;color:#111;padding:4px 14px 0}
.id{font-size:13px;text-align:center;color:#555;padding:2px 0 12px}
.bot{background:${LIME};color:${DARK};text-align:center;font-weight:800;font-size:14px;padding:9px}
</style></head><body><div class="s">
<div class="top"><div class="brand">Jorgo<span>arenda</span></div><div class="tag">Электровелосипед ижарасы</div></div>
<div class="qr">${svg}</div>
<div class="name">${esc(b.name)}</div><div class="id">ID: ${esc(b.id)}</div>
<div class="bot">📷 Камера менен скандаңыз</div>
</div><script>window.onload=function(){setTimeout(function(){print()},400)}</script></body></html>`);
  w.document.close();
}

export function BikeQRCard({ bike, equipment }: { bike: RentalBike; equipment?: Equipment }) {
  const text = bikeQrText(bike, equipment);
  return (
    <View style={{ alignItems: 'center', gap: 12 }}>
      <View style={styles.sticker}>
        <View style={styles.top}>
          <Text style={styles.brand}>
            Jorgo<Text style={{ color: LIME }}>arenda</Text>
          </Text>
          <Text style={styles.tag}>ЭЛЕКТРОВЕЛОСИПЕД ИЖАРАСЫ</Text>
        </View>
        <View style={{ padding: 16, paddingBottom: 6, alignItems: 'center' }}>
          <QRView text={text} />
        </View>
        <Text style={styles.name}>{bike.name}</Text>
        <Text style={styles.id}>ID: {bike.id}</Text>
        <View style={styles.bot}>
          <Text style={styles.botText}>📷 Камера менен скандаңыз</Text>
        </View>
      </View>
      <Text style={styles.hint}>Камера менен окутса, велосипеддин бардык маалыматы чыгат: баасы, күрөө, GPS, батареялар, мүнөздөмөлөр.</Text>
      {Platform.OS === 'web' && <Button title="Басып чыгаруу (наклейка)" icon="printer" onPress={() => printSticker(bike, text)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  sticker: { width: 300, borderRadius: 26, overflow: 'hidden', backgroundColor: '#fff', borderWidth: 3, borderColor: GREEN },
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
