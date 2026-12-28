// Ижарачыга Gmail аркылуу кат (Supabase Edge Function, Deno).
//   GET  → { configured } — Gmail сырлары киргизилгенби (сырдын өзү эч качан кайтарылбайт).
//   POST → кат жөнөтүү. Базадан (send_rent_email) гана чакырылат: x-hook-secret текшерилет.
// Сырлар (Supabase → Edge Functions → Secrets, ээси өзү киргизет):
//   GMAIL_USER         — жөнөтүүчү Gmail дарек
//   GMAIL_APP_PASSWORD — ошол Gmail'дин 16 белгилүү App Password'у
// Gmail SMTP 465-порт (Edge Functions 25 жана 587-портторду жаап коёт).
// Жайгаштыруу: GitHub → Actions → «Supabase functions», --no-verify-jwt.
import nodemailer from 'npm:nodemailer@6.9.16';
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const USER = Deno.env.get('GMAIL_USER') ?? '';
const PASS = (Deno.env.get('GMAIL_APP_PASSWORD') ?? '').replace(/\s/g, '');

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// Jorgoarenda кат шаблону (почта программаларына ылайык: таблица + inline стиль)
const html = (title: string, body: string) => `<!doctype html><html><body style="margin:0;background:#F1F5F2;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F5F2;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;border:2px solid #2E7D32">
<tr><td style="background:#0B3D1E;padding:18px;text-align:center">
<div style="font-size:30px;font-weight:900;color:#ffffff">Jorgo<span style="color:#8BC34A">arenda</span></div>
<div style="font-size:11px;letter-spacing:2px;color:#D9F2DC">ЭЛЕКТРОВЕЛОСИПЕД ИЖАРАСЫ</div></td></tr>
<tr><td style="padding:22px 22px 8px"><div style="font-size:20px;font-weight:800;color:#111">${esc(title)}</div></td></tr>
<tr><td style="padding:0 22px 22px"><div style="font-size:16px;line-height:24px;color:#333">${esc(body).replace(/\n/g, '<br>')}</div></td></tr>
<tr><td style="background:#8BC34A;padding:10px;text-align:center;font-size:13px;font-weight:700;color:#0B3D1E">Jorgo Eco Service · +996 704 990 990 · instagram.com/jorgo.ecoservice</td></tr>
</table>
<div style="font-size:11px;color:#64748B;padding-top:10px">Бул кат Jorgo колдонмосундагы ижараңыз боюнча автоматтык түрдө жөнөтүлдү.</div>
</td></tr></table></body></html>`;

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;
const mailer = () => (transport ??= nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: USER, pass: PASS } }));

Deno.serve(async (req) => {
  try {
    if (req.method === 'GET') return json({ configured: !!USER && PASS.length >= 16 });
    if (req.method !== 'POST') return json({ error: 'method' }, 405);
    const { data: c, error } = await sb.from('rent_email_config').select('hook_secret').eq('id', 1).maybeSingle();
    if (error || !c) return json({ error: 'not configured (045)' }, 500);
    if (req.headers.get('x-hook-secret') !== c.hook_secret) return json({ error: 'forbidden' }, 403);
    if (!USER || PASS.length < 16) return json({ error: 'GMAIL_USER / GMAIL_APP_PASSWORD secrets missing' }, 500);

    const { to, title, body } = await req.json();
    const t = String(title ?? '').slice(0, 150);
    const b = String(body ?? '').slice(0, 2000);
    if (typeof to !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return json({ error: 'bad to' }, 400);
    await mailer().sendMail({ from: { name: 'Jorgoarenda', address: USER }, to, subject: t, text: `${t}\n\n${b}\n\nJorgo Eco Service · +996 704 990 990`, html: html(t, b) });
    return json({ ok: true });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
