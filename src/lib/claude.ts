import { t } from './i18n';
import { RECEIPT_SCHEMA, type ReceiptReading } from './receipts';

/**
 * Lectura de recibos con Claude. La llamada sale directamente del dispositivo
 * con la clave de API del usuario: Supabase nunca ve el recibo en claro.
 * Se usa la API REST con fetch porque el SDK de Anthropic no carga en el
 * motor JS de React Native (Hermes).
 */

export const RECEIPT_MODELS = [
  { id: 'claude-opus-5-5', label: 'Opus 5.5', hint: 'el más preciso' },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', hint: 'más rápido y barato' },
] as const;
export const DEFAULT_RECEIPT_MODEL = 'claude-opus-5-5';

export type ReceiptInput =
  | { kind: 'image'; base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' }
  | { kind: 'pdf'; base64: string }
  | { kind: 'text'; text: string; pdfs?: string[] };

export interface ReceiptContext {
  categories: string[];
  merchants: string[];
  baseCurrency: string;
  today: string; // YYYY-MM-DD
  /** País donde está el usuario ahora, si se sabe (ayuda con la moneda). */
  countryCode?: string | null;
}

export class ReceiptError extends Error {}

const SYSTEM = `Lees recibos, facturas y correos de confirmación de compra para una app de gastos personales.
Extrae los datos del gasto y devuélvelos en el formato pedido. Reglas:
- total: el importe final pagado (con impuestos y propina), positivo. Si hay varios importes, el total cobrado.
- currency: deduce la moneda del símbolo, del país o del idioma del recibo; "$" en Canadá es CAD y en EE. UU. es USD.
- date y time: los de la compra, no los de impresión ni vencimiento. Si el año no aparece, usa el más probable antes de la fecha de hoy.
- merchant: el nombre comercial conocido y limpio, sin números de tienda, códigos ni razón social (p. ej. "MERCADONA 1234" es "Mercadona", "TIM HORTONS #0412" es "Tim Hortons"). Si coincide con uno de los comercios conocidos, escríbelo exactamente igual.
- name: una descripción corta en español de lo comprado (p. ej. "Compra en el súper", "Cena", "Taxi al aeropuerto").
- category: elige una de las categorías dadas, escrita exactamente igual; null si ninguna encaja.
- is_refund: true solo si es una devolución o un reembolso.
- Usa null en lo que no se pueda leer. Si no es un recibo ni una compra, is_receipt es false.`;

function contextText(ctx: ReceiptContext): string {
  return [
    `Hoy es ${ctx.today}. Moneda principal del usuario: ${ctx.baseCurrency}.`,
    ctx.countryCode ? `El usuario está ahora en el país ${ctx.countryCode}.` : '',
    `Categorías: ${ctx.categories.join(' | ')}`,
    ctx.merchants.length ? `Comercios conocidos: ${ctx.merchants.slice(0, 80).join(' | ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

type Block = Record<string, unknown>;

/** Lee un recibo (foto, PDF o texto de un correo) con Claude. */
export async function readReceipt(
  apiKey: string,
  input: ReceiptInput,
  ctx: ReceiptContext,
  model: string = DEFAULT_RECEIPT_MODEL,
): Promise<ReceiptReading> {
  const content: Block[] = [];
  if (input.kind === 'image')
    content.push({ type: 'image', source: { type: 'base64', media_type: input.mediaType, data: input.base64 } });
  else if (input.kind === 'pdf')
    content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: input.base64 } });
  else {
    for (const pdf of input.pdfs ?? [])
      content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf } });
    content.push({ type: 'text', text: `Correo:\n\n${input.text}` });
  }
  content.push({ type: 'text', text: `${contextText(ctx)}\n\nExtrae los datos de este recibo.` });

  // Si el modelo principal declina, la API reintenta con otro modelo en la misma llamada.
  const fallback = model === 'claude-opus-5-5';
  const body = {
    model,
    max_tokens: 16000,
    system: SYSTEM,
    ...(fallback ? { fallbacks: 'default' } : {}),
    output_config: { effort: 'low', format: { type: 'json_schema', schema: RECEIPT_SCHEMA } },
    messages: [{ role: 'user', content }],
  };

  let res: Response;
  try {
    res = await fetchWithTimeout(API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
        ...(fallback ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ReceiptError(t('Sin conexión con Claude. Revisa tu conexión e inténtalo de nuevo.'));
  }
  const json = (await res.json().catch(() => null)) as {
    content?: { type: string; text?: string }[];
    stop_reason?: string;
    error?: { message?: string };
  } | null;
  if (!res.ok) {
    const msg = json?.error?.message ?? res.statusText;
    if (res.status === 401) throw new ReceiptError(t('La clave de API de Claude no es válida. Revísala en Ajustes.'));
    if (res.status === 403) throw new ReceiptError(t('Tu clave de Claude no tiene permiso para este modelo.'));
    if (res.status === 429 || res.status === 529)
      throw new ReceiptError(t('Claude está recibiendo demasiadas peticiones. Inténtalo en un momento.'));
    if (res.status === 400 && /credit|billing|balance/i.test(msg))
      throw new ReceiptError(t('Tu cuenta de Claude no tiene crédito. Recárgala en console.anthropic.com.'));
    if (res.status === 400) throw new ReceiptError(t('Claude no pudo leer el archivo: {e}', { e: msg }));
    throw new ReceiptError(t('Error de Claude ({s}): {e}', { s: res.status, e: msg }));
  }
  if (json?.stop_reason === 'refusal') throw new ReceiptError(t('Claude no quiso leer este archivo.'));
  if (json?.stop_reason === 'max_tokens') throw new ReceiptError(t('La respuesta de Claude quedó incompleta. Inténtalo de nuevo.'));
  const text = (json?.content ?? []).map((b) => (b.type === 'text' ? (b.text ?? '') : '')).join('');
  try {
    return JSON.parse(text) as ReceiptReading;
  } catch {
    throw new ReceiptError(t('Claude devolvió una respuesta que no se pudo interpretar.'));
  }
}

const API_URL = 'https://api.anthropic.com/v1/messages';

/** fetch con límite de tiempo (los recibos grandes pueden tardar). */
async function fetchWithTimeout(url: string, init: RequestInit, ms = 90_000): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}
