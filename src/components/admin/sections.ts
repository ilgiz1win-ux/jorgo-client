import type { IconName } from '../../data/products';

export type Tile = { href: '/admin/stats' | '/admin/rent-requests' | '/admin/rentals' | '/admin/rent-terms' | '/admin/notifications' | '/admin/admins' | '/admin/masters' | '/admin/broadcast' | '/admin/branches' | '/admin/orders' | '/admin/customers' | '/admin/repairs' | '/admin/applications' | '/admin/home' | '/admin/promos' | '/admin/services' | '/admin/reviews' | '/admin/gallery' | '/admin/chats' | '/admin/assistant' | '/admin/wallets' | '/admin/finance' | '/admin/listings' | '/admin/partners' | '/admin/ijara' | '/admin/rent-register' | '/admin/scan' | '/admin/bike-repairs' | '/admin/master-work' | '/admin/my-work'; title: string; text: string; icon: IconName; color: string };

// Ижара панели — дүкөндөн өзүнчө
export const RENT_SECTIONS: Tile[] = [
  { href: '/admin/rent-register', title: 'Ижарага каттоо', text: 'Кардардын Gmail\'и боюнча: паспорт, селфи, туугандар', icon: 'account-plus', color: '#16A34A' },
  { href: '/admin/rent-requests', title: 'Ижаралар жана төлөмдөр', text: 'Өтүнмөлөр, ким төлөдү, ким кечиктирди', icon: 'clipboard-account', color: '#2563EB' },
  { href: '/admin/scan', title: 'QR сканер', text: 'Велосипеддеги QR: баасы, GPS, батарея, ким ижарада', icon: 'qrcode-scan', color: '#0B3D1E' },
  { href: '/admin/bike-repairs', title: 'Ремонт эсеби', text: 'Точкалардагы ремонт: запчасть, мастер, ким төлөдү, карыз', icon: 'wrench-cog', color: '#9A3412' },
  { href: '/admin/rentals', title: 'Велосипеддер', text: 'Баалар, GPS жана батарея номерлери', icon: 'bicycle-electric', color: '#0F766E' },
  { href: '/admin/rent-terms', title: 'Ижаранын шарттары', text: 'Кардар ижарага алганда көрө турган шарттар', icon: 'file-document-edit', color: '#92400E' },
  { href: '/admin/partners', title: 'Партнерлорго төлөм', text: 'Ижарага берүүчүлөр: канча иштеди, канча тапты, төлөм + скриншот', icon: 'handshake', color: '#0E7490' },
  { href: '/admin/listings', title: 'Жарыялар', text: 'Партнерлордун ижара жарыялары жана сатуу жарыялары', icon: 'tag-multiple', color: '#0F766E' },
  { href: '/admin/customers', title: 'Ижарага катталгандар', text: 'Документтерди текшерүү жана ырастоо', icon: 'account-check', color: '#334155' },
  { href: '/admin/wallets', title: 'Баланс', text: 'Толуктоолорду ырастоо, баланстар', icon: 'wallet', color: '#15803D' },
  { href: '/admin/chats', title: 'Чат', text: 'Кардарлар жазат — жооп бериңиз', icon: 'chat-processing', color: '#7C3AED' },
  { href: '/admin/notifications', title: 'Билдирмелер', text: 'Жаңы өтүнмөлөр, төлөм күнү', icon: 'bell-ring', color: '#D97706' },
];

// Эки панелде тең бар бөлүмдөр жана башкы админдики
export const COMMON_SECTIONS: Tile[] = [
  { href: '/admin/admins', title: 'Админдер', text: 'Админ кошуу, ролу (ижара / дүкөн), алып салуу', icon: 'shield-account', color: '#475569' },
];

// Бөлүм кайсы панелге таандык: ижара админи дүкөндүн бөлүмүнө кире албайт жана тескерисинче
// Акча жана админдер — башкы админ гана
export const MAIN_ONLY = ['/admin/admins', '/admin/finance'];
const RENT_ONLY = ['/admin/ijara', '/admin/rent-register', '/admin/scan', '/admin/bike-repairs', '/admin/rent-requests', '/admin/rentals', '/admin/rent-terms', '/admin/partners', '/admin/partner/', '/admin/contract/'];
const SHARED = ['/admin/listings', '/admin/customers', '/admin/customer/', '/admin/wallets', '/admin/chats', '/admin/chat/', '/admin/notifications'];
type Role = 'all' | 'rent' | 'shop' | 'branch';
// Точканын телефону: QR сканер жана ремонт гана
const BRANCH_PATHS = ['/admin/scan', '/admin/bike-repairs', '/admin/notifications', '/admin/my-work'];
// Мастердин өз аккаунту (точка ролу + мастер) — «Менин ишим» барагына
export const homeOf = (role: Role, isMaster = false) => (role === 'rent' ? '/admin/ijara' : role === 'branch' ? (isMaster ? '/admin/my-work' : '/admin/scan') : '/admin');
export const forRole = (role: Role, tiles: Tile[]) => tiles.filter((t) => canOpen(role, t.href));
export function canOpen(role: Role, path: string): boolean {
  if (role === 'all') return true;
  const p = path.replace(/\/$/, '');
  if (role === 'branch') return BRANCH_PATHS.some((s) => p.startsWith(s));
  if (MAIN_ONLY.some((s) => p.startsWith(s))) return false;
  if (SHARED.some((s) => p.startsWith(s))) return true;
  const rent = RENT_ONLY.some((s) => p.startsWith(s));
  return role === 'rent' ? rent : !rent;
}

export const SECTIONS: Tile[] = [
  { href: '/admin/chats', title: 'Чат', text: 'Кардарлар жана мастерлер жазат — жооп бериңиз', icon: 'chat-processing', color: '#7C3AED' },
  // ИИ жардамчы кийин кошулат (код даяр: /admin/assistant, supabase/functions/admin-assistant)
  { href: '/admin/finance', title: 'Каржы жана абал', text: 'Акча кайдан түштү, соода, ижарадагы велосипеддер', icon: 'finance', color: '#0F172A' },
  { href: '/admin/wallets', title: 'Баланс жана выезд акысы', text: 'Толуктоолорду ырастоо, баланстар, выезд баасы', icon: 'wallet', color: '#15803D' },
  { href: '/admin/orders', title: 'Заказдар', text: 'Алып кетти / отказ, экспресс жол акысы', icon: 'truck-fast', color: '#D97706' },
  { href: '/admin/listings', title: 'Кардарлардын жарыялары', text: 'Велосипед сатуу: ырастоо, акысыз/акылуу', icon: 'tag-multiple', color: '#0F766E' },
  { href: '/admin/customers', title: 'Кардарлар', text: 'Катталгандар жана кара тизме', icon: 'account-group', color: '#334155' },
  { href: '/admin/broadcast', title: 'Билдирме жөнөтүү', text: 'Акция, арзандатуу — бардык кардарларга', icon: 'send', color: '#DB2777' },
  { href: '/admin/stats', title: 'Статистика', text: 'Канча адам кирди, кайсы точкага канча заказ', icon: 'chart-bar', color: '#111827' },
  { href: '/admin/branches', title: 'Точкалар', text: 'Точкалардын жана экспресстин номерлери', icon: 'store-marker', color: '#0D9488' },
  { href: '/admin/home', title: 'Башкы бет', text: 'Чоң баннер жана сандар', icon: 'home-edit', color: '#2E7D32' },
  { href: '/admin/promos', title: 'Акциялар', text: 'Баннерлер жана слайдер', icon: 'bullhorn', color: '#7C3AED' },
  { href: '/admin/services', title: 'Оңдоо', text: 'Кызматтар жана баалар', icon: 'wrench', color: '#EA580C' },
  { href: '/admin/repairs', title: 'Оңдоо жана выезд заказдары', text: 'Кайсы мастерге түштү, абалы', icon: 'wrench-clock', color: '#9A3412' },
  { href: '/admin/applications', title: 'Мастер болом дегендер', text: 'Жумушка өтүнмөлөр', icon: 'account-plus', color: '#4D7C0F' },
  { href: '/admin/masters', title: 'Мастерлер', text: 'Каттоо (Gmail), сүрөтү, адистиги, филиалы, пайызы', icon: 'account-hard-hat', color: '#B45309' },
  { href: '/admin/master-work', title: 'Мастерлердин иши', text: 'Жумушка келген убакыт, кызматтар, пайыз, которулган акча', icon: 'account-cash', color: '#7C2D12' },
  { href: '/admin/reviews', title: 'Пикирлер', text: 'Кардарлар жазган пикирлерди ырастоо', icon: 'star', color: '#CA8A04' },
  { href: '/admin/gallery', title: 'Галерея', text: 'Чейин / кийин сүрөттөр', icon: 'image-multiple', color: '#0284C7' },
];

