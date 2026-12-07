// Jorgo сайтынын service worker'и: колдонмону телефонго орнотууга мүмкүндүк берет
// жана интернет начар болгондо акыркы жүктөлгөн нерселерди көрсөтөт.
// Supabase сыяктуу башка сайттарга суроо-талаптарга тийбейт.
const CACHE = 'jorgo-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Барактар: адегенде интернеттен (жаңы версия), болбосо сакталганынан
  // /links/ — Instagram үчүн өзүнчө барак, колдонмонун кабыгына сакталбайт
  if (req.mode === 'navigate' && url.pathname.includes('/links')) return;
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('app-shell', copy));
          return res;
        })
        .catch(() => caches.match('app-shell')),
    );
    return;
  }

  // JS, шрифттер, сүрөттөр: аттарында хэш бар, ошондуктан сакталганынан
  if (url.pathname.includes('/_expo/static/') || url.pathname.includes('/assets/') || url.pathname.endsWith('.png')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

// ---------- Push-билдирмелер (веб-push) ----------
// Сервер { title, body, link } жөнөтөт. iPhone'до бул башкы экранга кошулган сайтта гана иштейт (iOS 16.4+).
self.addEventListener('push', (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch (e) {
    d = { body: event.data ? event.data.text() : '' };
  }
  const scope = self.registration.scope;
  event.waitUntil(
    self.registration.showNotification(d.title || 'Jorgo Eco Service', {
      body: d.body || '',
      icon: scope + 'icon-192.png',
      badge: scope + 'icon-192.png',
      data: { link: d.link || '/' },
      tag: d.link || undefined,
    }),
  );
});

// Билдирмени басканда: тиешелүү бетти ачабыз (сайт ачык болсо — ошол терезеде)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const scope = self.registration.scope; // мисалы https://…/jorgo-client/ же …/jorgo-client/panel/
  let link = (event.notification.data && event.notification.data.link) || '/';
  // Админге келген билдирме кардардын сайтында ачылса — админ панелге жөнөтөбүз
  let base = scope;
  if (link.indexOf('/admin') === 0 && scope.indexOf('/panel/') === -1) base = scope + 'panel/';
  const url = new URL(link.replace(/^\//, ''), base).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.indexOf(base) === 0 && 'focus' in c) {
          c.navigate(url).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
