import { translate, type Lang } from '../i18n';

// Башкы беттин жөндөөлөрү, кардарлардын пикирлери жана «чейин / кийин» галереясы.
// Баарын админ панелден өзгөртсө болот.

export type Stat = { value: string; label: string };

export type SiteSettings = {
  heroImageUrl?: string;
  heroTitle: string;
  heroText: string;
  stats: Stat[];
};

export const DEFAULT_SETTINGS: SiteSettings = {
  heroTitle: 'Электровелосипеддер жана оңдоо',
  heroText: 'Запчасттар, батареялар жана тез оңдоо — Бишкекте 3 филиал',
  stats: [
    { value: '8 800+', label: 'Instagram жазылуучу' },
    { value: '3', label: 'филиал' },
    { value: '✓', label: 'кепилдик' },
    { value: '9–21', label: 'күн сайын' },
  ],
};

// Выезд кызматы: админ убактылуу өчүрүп, кайра күйгүзө алат (settings, key = 'outcall')
export type OutcallSettings = { enabled: boolean; note: string };
export const DEFAULT_OUTCALL: OutcallSettings = { enabled: true, note: '' };

// Башка бөлүмдөр: админ убактылуу өчүрөт (settings, key = 'sections')
export type SectionKey = 'repair' | 'rent' | 'sell' | 'partnerRent';
export type SectionsSettings = Record<SectionKey, OutcallSettings>;
export const SECTION_KEYS: SectionKey[] = ['repair', 'rent', 'sell', 'partnerRent'];
export const DEFAULT_SECTIONS: SectionsSettings = { repair: { ...DEFAULT_OUTCALL }, rent: { ...DEFAULT_OUTCALL }, sell: { ...DEFAULT_OUTCALL }, partnerRent: { ...DEFAULT_OUTCALL } };

export type Review = {
  id: string;
  name: string;
  text: string;
  rating: number; // 1–5
};

// Точкалар (филиалдар): ар биринин өз WhatsApp номери — заказ ошол номерге кетет
export type Branch = { name: string; whatsapp: string };

// Башка облустарга жөнөтүүчү экспресс кызматы: заказ анын номерине түз кетет, курьери бизден алып кетет
export type Express = { name: string; whatsapp: string };

// Оңдоо мастерлери (админ панелден башкарылат)
export type Master = {
  id: string;
  name: string;
  photoUrl?: string;
  specialty: string;
  experience: string;
  branch: string;
  active: boolean;
  rating: number; // 0–5
  orders: number; // аткарылган заказдар
  hoursFrom: string; // "09:00"
  hoursTo: string; // "18:00"
  outcall: boolean; // жумуштан кийин выездге чыгат
  outcallNote: string; // мисалы "18:00–22:00, 500 сомдон"
};

export type GalleryItem = {
  id: string;
  title: string;
  beforeUrl?: string;
  afterUrl?: string;
};

// Админ өзгөртө элек болсо, баштапкы тексттерди тандалган тилде көрсөтөбүз.
// Админ жазган тексттер жазылган бойдон калат.

export function localizeSettings(s: SiteSettings, lang: Lang): SiteSettings {
  if (lang === 'ky') return s;
  return {
    ...s,
    heroTitle: s.heroTitle === DEFAULT_SETTINGS.heroTitle ? translate(lang, 'home.defaultHeroTitle') : s.heroTitle,
    heroText: s.heroText === DEFAULT_SETTINGS.heroText ? translate(lang, 'home.defaultHeroText') : s.heroText,
  };
}

const DEFAULT_STAT_KEYS = ['home.statFollowers', 'home.statBranches', 'home.statWarranty', 'home.statDaily'] as const;

export function localizeStats(stats: Stat[], lang: Lang): Stat[] {
  if (lang === 'ky') return stats;
  return stats.map((st, i) =>
    DEFAULT_SETTINGS.stats[i] && st.label === DEFAULT_SETTINGS.stats[i].label ? { ...st, label: translate(lang, DEFAULT_STAT_KEYS[i]) } : st,
  );
}
