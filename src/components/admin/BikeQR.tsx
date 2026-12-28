import { create } from "qrcode/lib/core/qrcode";
import { useMemo } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { RentalBike } from "../../data/rentals";
import { Equipment } from "../../lib/contentApi";
import { formatPrice } from "../../lib/format";
import { Button } from "../ui";
import { colors, radius } from "../../config/theme";

// Ар бир ижара велосипединин QR коду: ичинде велосипеддин бардык маалыматы (текст түрүндө).
// Каалаган телефондун камерасы интернетсиз эле окуйт.
export function bikeQrText(b: RentalBike, e?: Equipment): string {
  const lines = [
    "JORGO ECO SERVICE — ижара велосипеди",
    `Аталышы: ${b.name}`,
    `ID: ${b.id}`,
    `Абалы: ${b.available ? "Бош" : "Ижарада"}`,
    b.priceWeek ? `Жумасына: ${formatPrice(b.priceWeek)}` : "",
    b.priceMonth ? `Айына: ${formatPrice(b.priceMonth)}` : "",
    b.deposit ? `Күрөө: ${formatPrice(b.deposit)}` : "",
    e?.gpsNo ? `GPS: ${e.gpsNo}` : "",
    e?.battery1No ? `1-батарея: ${e.battery1No}` : "",
    e?.battery2No ? `2-батарея: ${e.battery2No}` : "",
    ...(b.specs ?? []).map(([k, v]) => `${k}: ${v}`),
    b.description ? `Сүрөттөмө: ${b.description.slice(0, 300)}` : "",
  ];
  return lines.filter(Boolean).join("\n").slice(0, 1200);
}

const matrix = (text: string) => {
  const m = create(text, { errorCorrectionLevel: "M" }).modules;
  return Array.from({ length: m.size }, (_, r) =>
    Array.from({ length: m.size }, (_, c) => !!m.get(r, c)),
  );
};

export const qrSvg = (text: string, px = 8) => {
  const rows = matrix(text);
  const n = rows.length + 8; // 4 модуль ак чек
  let d = "";
  rows.forEach((row, r) =>
    row.forEach((on, c) => on && (d += `M${c + 4} ${r + 4}h1v1h-1z`)),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${n * px}" height="${n * px}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
};

// QR сүрөтү: ар бир сап — кара тилкелер (View'лор аз болсун деп катар кара модулдар бириктирилет)
export function QRView({ text, size = 220 }: { text: string; size?: number }) {
  const rows = useMemo(() => matrix(text), [text]);
  const cell = size / rows.length;
  return (
    <View
      style={{
        width: size + cell * 8,
        height: size + cell * 8,
        padding: cell * 4,
        backgroundColor: "#fff",
      }}
    >
      {rows.map((row, r) => {
        const runs: { x: number; w: number }[] = [];
        row.forEach((on, c) => {
          if (!on) return;
          const last = runs[runs.length - 1];
          if (last && last.x + last.w === c) last.w++;
          else runs.push({ x: c, w: 1 });
        });
        return (
          <View key={r} style={{ height: cell, position: "relative" }}>
            {runs.map((s) => (
              <View
                key={s.x}
                style={{
                  position: "absolute",
                  left: s.x * cell,
                  width: s.w * cell + 0.3,
                  height: cell + 0.3,
                  backgroundColor: "#000",
                }}
              />
            ))}
          </View>
        );
      })}
    </View>
  );
}

const esc = (s: string) =>
  s.replace(
    /[&<>"]/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!,
  );

// Вебде: велосипедге жабыштыруу үчүн басып чыгаруу (наклейка)
function printSticker(b: RentalBike, text: string) {
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>QR · ${esc(b.name)}</title><style>body{font-family:system-ui,sans-serif;display:flex;justify-content:center;padding:24px}.s{border:2px dashed #999;border-radius:16px;padding:16px 20px;text-align:center;width:320px}h1{font-size:18px;margin:6px 0}p{margin:2px 0;color:#444;font-size:12px}svg{width:280px;height:280px}</style></head><body><div class="s"><p><b>JORGO ECO SERVICE</b></p>${qrSvg(text)}<h1>${esc(b.name)}</h1><p>ID: ${esc(b.id)}</p></div><script>setTimeout(function(){print()},300)</script></body></html>`,
  );
  w.document.close();
}

export function BikeQRCard({
  bike,
  equipment,
}: {
  bike: RentalBike;
  equipment?: Equipment;
}) {
  const text = bikeQrText(bike, equipment);
  return (
    <View style={styles.card}>
      <QRView text={text} />
      <Text style={styles.name}>{bike.name}</Text>
      <Text style={styles.hint}>
        Телефондун камерасы менен окутса, велосипеддин бардык маалыматы чыгат:
        баасы, күрөө, GPS, батареялар, мүнөздөмөлөр.
      </Text>
      {Platform.OS === "web" && (
        <Button
          title="Басып чыгаруу (наклейка)"
          icon="printer"
          onPress={() => printSticker(bike, text)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
    borderRadius: radius.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  name: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
    textAlign: "center",
  },
  hint: {
    fontSize: 12,
    color: colors.muted,
    textAlign: "center",
    lineHeight: 17,
  },
});
