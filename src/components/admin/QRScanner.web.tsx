import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { colors } from '../../config/theme';

// Вебдеги админ панель: телефондун/компьютердин камерасы менен QR окуу (jsQR — таза JS)
export function QRScanner({ onCode, active }: { onCode: (text: string) => void; active: boolean }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cb = useRef(onCode);
  cb.current = onCode;

  useEffect(() => {
    if (!active) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tick = () => {
      if (stopped) return;
      const v = video.current;
      if (v && ctx && v.readyState >= 2 && v.videoWidth) {
        const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
        if (r?.data) cb.current(r.data);
      }
      raf = requestAnimationFrame(tick);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => {});
        }
        setErr(null);
        raf = requestAnimationFrame(tick);
      } catch (e) {
        const m = e instanceof Error ? e.name + e.message : '';
        setErr(/NotAllowed|Permission/i.test(m) ? 'Камерага уруксат берилген жок. Браузердин дарек тилкесинен камерага уруксат бериңиз.' : 'Камера табылган жок. Велосипеддин ID\'син төмөн жазыңыз.');
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [active]);

  return (
    <View style={{ gap: 8 }}>
      <View style={{ width: '100%', maxWidth: 420, aspectRatio: 1, alignSelf: 'center', borderRadius: 20, overflow: 'hidden', backgroundColor: '#0F172A' }}>
        <video ref={video} muted playsInline autoPlay style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: '15%', top: '15%', right: '15%', bottom: '15%', borderWidth: 3, borderColor: '#8BC34A', borderRadius: 18 }} />
      </View>
      {err && <Text style={{ color: colors.danger, textAlign: 'center' }}>{err}</Text>}
    </View>
  );
}
