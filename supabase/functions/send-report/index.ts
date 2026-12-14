// Envía por correo el informe mensual que la app ya calculó en el dispositivo.
// El servidor no puede leer los gastos (cifrado de extremo a extremo): solo
// recibe este resumen en texto, lo manda y no lo guarda.
//
// Solo se envía al correo de la cuenta que llama (no a direcciones ajenas) y
// una vez por mes (tabla report_emails), aunque lo pidan varios dispositivos.
//
// Secretos: RESEND_API_KEY (obligatorio) y REPORT_FROM (opcional, p. ej.
// "Gastos <informes@tu-dominio.com>"; por defecto, el remitente de pruebas de
// Resend, que solo entrega al correo con el que creaste la cuenta de Resend).
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'method' });

  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) return json(503, { error: 'not_configured' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (!user?.email) return json(401, { error: 'auth' });

  let body: { month?: unknown; subject?: unknown; text?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'body' });
  }
  const { month, subject, text } = body;
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return json(400, { error: 'month' });
  if (typeof subject !== 'string' || !subject.trim() || subject.length > 200) return json(400, { error: 'subject' });
  if (typeof text !== 'string' || !text.trim() || text.length > 20000) return json(400, { error: 'text' });

  // una vez por usuario y mes: el primero que llega se queda el turno
  const { error: claimErr } = await admin.from('report_emails').insert({ user_id: user.id, month });
  if (claimErr) {
    if (claimErr.code === '23505') return json(200, { status: 'already_sent' });
    return json(500, { error: 'db', detail: claimErr.message });
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('REPORT_FROM') || 'Gastos <onboarding@resend.dev>',
      to: [user.email],
      subject: subject.trim(),
      text,
      html: `<pre style="font-family:system-ui,-apple-system,sans-serif;font-size:15px;line-height:1.5;white-space:pre-wrap">${escapeHtml(text)}</pre>`,
    }),
  });
  if (!res.ok) {
    // se libera el turno para reintentar más tarde
    await admin.from('report_emails').delete().eq('user_id', user.id).eq('month', month);
    return json(502, { error: 'send', detail: (await res.text()).slice(0, 500) });
  }
  return json(200, { status: 'sent' });
});
