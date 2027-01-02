import { Platform } from 'react-native';
import { beep } from './queue';

// Точкадагы экран: «Жүз эки номер, сиздин кезегиңиз келди» деп үн менен айтуу.
// Даяр үн файлдары public/sounds/queue/*.mp3 (h1–h9 жүздөр, k миң, t1–t9 ондуктар, u1–u9 бирдиктер, tail фраза).
// Файл жок же ойнобосо — браузердин өз үнү (speechSynthesis) менен ошол эле текст айтылат.

const UNITS = ['', 'бир', 'эки', 'үч', 'төрт', 'беш', 'алты', 'жети', 'сегиз', 'тогуз'];
const TENS = ['', 'он', 'жыйырма', 'отуз', 'кырк', 'элүү', 'алтымыш', 'жетимиш', 'сексен', 'токсон'];
export const TAIL = 'номер, сиздин кезегиңиз келди';

// 102 → ['h1', 'u2'];  1250 → ['k', 'h2', 't5']
export function numberKeys(n: number): string[] {
  const keys: string[] = [];
  let x = Math.max(0, Math.floor(n));
  if (x >= 1000) {
    keys.push('k');
    x %= 1000;
  }
  const h = Math.floor(x / 100);
  const t = Math.floor((x % 100) / 10);
  const u = x % 10;
  if (h) keys.push('h' + h);
  if (t) keys.push('t' + t);
  if (u) keys.push('u' + u);
  return keys;
}
export function numberWords(n: number): string {
  return numberKeys(n)
    .map((k) => (k === 'k' ? 'миң' : k[0] === 'h' ? (k === 'h1' ? 'жүз' : `${UNITS[+k[1]]} жүз`) : k[0] === 't' ? TENS[+k[1]] : UNITS[+k[1]]))
    .join(' ');
}
export const announceText = (n: number) => `${numberWords(n)} ${TAIL}`;

const base = () => {
  if (typeof window === 'undefined') return '';
  const p = window.location.pathname;
  const i = p.search(/\/(screen|queue)(\/|$|\?)/);
  return i > 0 ? p.slice(0, i) : '';
};
const clipUrl = (key: string) => `${base()}/sounds/queue/${key}.mp3`;

const playClip = (key: string) =>
  new Promise<void>((resolve, reject) => {
    const a = new Audio(clipUrl(key));
    a.onended = () => resolve();
    a.onerror = () => reject(new Error('no clip ' + key));
    a.play().catch(reject);
  });

function speakFallback(text: string): Promise<void> {
  return new Promise((resolve) => {
    const s = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
    if (!s || typeof SpeechSynthesisUtterance === 'undefined') return resolve();
    const u = new SpeechSynthesisUtterance(text);
    const voices = s.getVoices();
    const v = voices.find((x) => /^ky/i.test(x.lang)) ?? voices.find((x) => /^kk/i.test(x.lang)) ?? voices.find((x) => /^ru/i.test(x.lang));
    if (v) u.voice = v;
    u.lang = v?.lang ?? 'ru-RU';
    u.rate = 0.9;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    s.speak(u);
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let busy: Promise<void> = Promise.resolve();

// Номерди жарыялоо (кезекке коюлат — бир убакта бир гана үн)
export function announce(n: number): Promise<void> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return Promise.resolve();
  busy = busy.then(async () => {
    beep();
    await wait(900);
    try {
      for (const k of [...numberKeys(n), 'tail']) await playClip(k);
    } catch {
      await speakFallback(announceText(n));
    }
    await wait(400);
  });
  return busy;
}

// Браузер үндү колдонуучу баскандан кийин гана ойнотот — баскыч ушул функцияны чакырат
export async function unlockSound(): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=');
    await a.play();
  } catch {
    // эч нерсе
  }
  try {
    (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis?.getVoices();
  } catch {
    // эч нерсе
  }
  return true;
}
