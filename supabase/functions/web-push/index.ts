// Веб-push (Supabase Edge Function, Deno): сайтка жазылган браузерлерге билдирме жөнөтөт —
// Android'деги Chrome жана iPhone'до башкы экранга кошулган сайт (iOS 16.4+).
//   GET  → { publicKey }  — сайт жазылуу үчүн VAPID ачык ачкычын алат (ачкычтар жок болсо, бир жолу жаралат).
//   POST → билдирме жөнөтүү. Базадан (send_web_push) гана чакырылат: x-hook-secret текшерилет.
// VAPID ачкычтары web_push_config таблицасында (эч ким окуй албайт); функция service_role менен иштейт.
// Жайгаштыруу: GitHub → Actions → «Supabase functions» (SUPABASE_ACCESS_TOKEN секрети менен), --no-verify-jwt.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

// VAPID байланыш дареги (push кызматтары үчүн): дүкөндүн Instagram'ы — сайттын дареги өзгөрсө да туруктуу
const SUBJECT = 'https://www.instagram.com/jorgo.ecoservice/';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

type Config = { public_key: string | null; private_key: string | null; hook_secret: string };

async function config(): Promise<Config> {
  const { data, error } = await sb.from('web_push_config').select('public_key,private_key,hook_secret').eq('id', 1).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('036_web_push.sql иштетиле элек');
  if (data.public_key && data.private_key) return data as Config;
  // Биринчи жолу: VAPID ачкычтарын жаратып сактайбыз (бир убакта эки чакырык келсе — биринчиси калат)
  const k = webpush.generateVAPIDKeys();
  await sb.from('web_push_config').update({ public_key: k.publicKey, private_key: k.privateKey }).eq('id', 1).is('public_key', null);
  const again = await sb.from('web_push_config').select('public_key,private_key,hook_secret').eq('id', 1).single();
  if (again.error) throw new Error(again.error.message);
  return again.data as Config;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const c = await config();
    if (req.method === 'GET') return json({ publicKey: c.public_key });
    if (req.method !== 'POST') return json({ error: 'method' }, 405);
    if (!c.hook_secret || req.headers.get('x-hook-secret') !== c.hook_secret) return json({ error: 'forbidden' }, 403);

    const { user_id, title, body, link } = await req.json();
    let q = sb.from('web_push_subs').select('endpoint,p256dh,auth');
    if (user_id) q = q.eq('user_id', user_id);
    const { data: subs, error } = await q;
    if (error) throw new Error(error.message);

    webpush.setVapidDetails(SUBJECT, c.public_key!, c.private_key!);
    const payload = JSON.stringify({ title: String(title ?? '').slice(0, 120), body: String(body ?? '').slice(0, 500), link: typeof link === 'string' ? link : '/' });
    let sent = 0;
    const gone: string[] = [];
    const errors: string[] = [];
    const list = subs ?? [];
    for (let i = 0; i < list.length; i += 50) {
      await Promise.all(
        list.slice(i, i + 50).map(async (s) => {
          try {
            await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: 'high' });
            sent++;
          } catch (e) {
            const code = (e as { statusCode?: number }).statusCode;
            // Жазылуу жок болуп кетти (колдонуучу уруксатты алып салды ж.б.) — өчүрөбүз
            if (code === 404 || code === 410) gone.push(s.endpoint);
            else if (errors.length < 3) errors.push(`${code ?? ''} ${(e as Error).message ?? e}`.slice(0, 200));
          }
        }),
      );
    }
    if (gone.length) await sb.from('web_push_subs').delete().in('endpoint', gone);
    return json({ total: list.length, sent, removed: gone.length, errors });
  } catch (e) {
    return json({ error: (e as Error).message ?? String(e) }, 500);
  }
});
