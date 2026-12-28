// qrcode пакетинин таза JS өзөгү (canvas/fs жок) — веб жана телефондо бирдей иштейт
declare module 'qrcode/lib/core/qrcode' {
  export function create(
    text: string,
    opts?: { errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' },
  ): { modules: { size: number; get(row: number, col: number): boolean | number } };
}
