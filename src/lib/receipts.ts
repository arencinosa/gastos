import { normalizeMerchant } from './merchants';
import type { Category, Expense } from './types';

/**
 * Fase 4: lógica pura de los recibos (sin red ni dispositivo), con pruebas.
 * La lectura con Claude está en claude.ts y el archivo cifrado en photos.ts.
 */

/** Lo que Claude devuelve al leer un recibo (antes de validarlo). */
export interface ReceiptReading {
  is_receipt: boolean;
  total: number | null;
  currency: string | null;
  date: string | null; // YYYY-MM-DD
  time: string | null; // HH:MM
  merchant_raw: string | null;
  merchant: string | null;
  name: string | null;
  category: string | null;
  country_code: string | null;
  city: string | null;
  is_refund: boolean;
}

/** Esquema JSON para la salida estructurada de Claude. */
export const RECEIPT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'is_receipt',
    'total',
    'currency',
    'date',
    'time',
    'merchant_raw',
    'merchant',
    'name',
    'category',
    'country_code',
    'city',
    'is_refund',
  ],
  properties: {
    is_receipt: { type: 'boolean', description: 'false si no es un recibo, factura o confirmación de compra' },
    total: { type: ['number', 'null'], description: 'Importe total pagado, positivo, con impuestos y propina' },
    currency: { type: ['string', 'null'], description: 'Código ISO 4217 de la moneda, p. ej. CAD' },
    date: { type: ['string', 'null'], description: 'Fecha de la compra, YYYY-MM-DD' },
    time: { type: ['string', 'null'], description: 'Hora de la compra, HH:MM en 24 h' },
    merchant_raw: { type: ['string', 'null'], description: 'Nombre del comercio tal como aparece' },
    merchant: { type: ['string', 'null'], description: 'Nombre limpio y conocido del comercio' },
    name: { type: ['string', 'null'], description: 'Descripción corta del gasto, en español' },
    category: { type: ['string', 'null'], description: 'Una de las categorías dadas, exactamente como está escrita' },
    country_code: { type: ['string', 'null'], description: 'Código ISO 3166-1 alfa-2 del país del comercio' },
    city: { type: ['string', 'null'], description: 'Ciudad del comercio' },
    is_refund: { type: 'boolean', description: 'true si es una devolución o reembolso' },
  },
} as const;

/** Datos del recibo listos para rellenar el formulario. */
export interface ReceiptFields {
  amount: number | null;
  currency: string | null;
  day: string | null;
  time: string | null;
  merchant: string | null;
  name: string | null;
  categoryId: string | null;
  countryCode: string | null;
  city: string | null;
  isRefund: boolean;
}

const clean = (s: unknown): string | null => (typeof s === 'string' && s.trim() ? s.trim() : null);

function validDay(s: string | null): string | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
}

/** Valida lo que devolvió Claude y lo lleva a las categorías y comercios del usuario. */
export function toReceiptFields(
  r: Partial<ReceiptReading>,
  categories: Pick<Category, 'id' | 'name' | 'archived'>[],
  merchants: { name: string; normalized_name: string; default_category_id: string | null }[] = [],
): ReceiptFields {
  const total = typeof r.total === 'number' && Number.isFinite(r.total) && r.total !== 0 ? Math.round(Math.abs(r.total) * 100) / 100 : null;
  const currency = clean(r.currency)?.toUpperCase() ?? null;
  const time = clean(r.time);
  const country = clean(r.country_code)?.toUpperCase() ?? null;

  // Comercio: si ya existe uno equivalente, se usa su nombre (y su categoría).
  const rawMerchant = clean(r.merchant) ?? clean(r.merchant_raw);
  let merchant = rawMerchant ? prettyMerchant(rawMerchant) : null;
  let merchantCategory: string | null = null;
  if (merchant) {
    const known = matchMerchant(merchant, merchants) ?? (r.merchant_raw ? matchMerchant(r.merchant_raw, merchants) : null);
    if (known) {
      merchant = known.name;
      merchantCategory = known.default_category_id;
    }
  }

  const active = categories.filter((c) => !c.archived);
  const key = (s: string) => normalizeMerchant(s);
  const wanted = clean(r.category);
  const byName = wanted ? active.find((c) => key(c.name) === key(wanted)) : undefined;
  const categoryId = merchantCategory && active.some((c) => c.id === merchantCategory) ? merchantCategory : (byName?.id ?? null);

  return {
    amount: total,
    currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
    day: validDay(clean(r.date)),
    time: time && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : null,
    merchant,
    name: clean(r.name),
    categoryId,
    countryCode: country && /^[A-Z]{2}$/.test(country) ? country : null,
    city: clean(r.city),
    isRefund: !!r.is_refund,
  };
}

function matchMerchant<M extends { normalized_name: string }>(name: string, merchants: M[]): M | null {
  const norm = normalizeMerchant(name);
  if (!norm) return null;
  return merchants.find((m) => m.normalized_name === norm) ?? null;
}

const SMALL_WORDS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'du', 'des', 'le', 'et', 'of', 'the', 'and']);
const BUSINESS_SUFFIX = /\b(inc|ltd|ltee|ltée|llc|corp|co|s\.?a\.?|s\.?l\.?|gmbh)\.?$/i;

/**
 * Nombre legible de un comercio a partir del texto de un recibo o del banco:
 * "MERCADONA 1234" -> "Mercadona", "TIM HORTONS #0412" -> "Tim Hortons",
 * "SQ *CAFE OLIMPICO" -> "Cafe Olimpico". Si ya tiene mayúsculas y minúsculas, se respeta.
 */
export function prettyMerchant(raw: string): string {
  let s = raw
    .replace(/^(sq|sp|tst|pp|paypal|pos|ach|dd)\s*\*\s*/i, '') // prefijos de pasarelas de pago
    .replace(/[#*]\s*\d+/g, ' ')
    .replace(/\b(store|tienda|no\.?|suc\.?|sucursal)\s*\d+\b/gi, ' ')
    .replace(/\b\d{3,}\b/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s,.\-*#]+$/g, '')
    .trim();
  s = s.replace(BUSINESS_SUFFIX, '').replace(/[\s,.\-]+$/g, '').trim();
  if (!s) return raw.trim();
  const mixed = /[a-zà-ÿ]/.test(s) && /[A-ZÀ-Þ]/.test(s);
  if (mixed) return s;
  return s
    .toLowerCase()
    .split(' ')
    .map((w, i) => {
      if (i > 0 && SMALL_WORDS.has(w)) return w;
      // una sigla sola (IGA, SAQ, KFC) se deja en mayúsculas
      if (w.length <= 3 && !s.includes(' ') && /^[a-z]+$/.test(w)) return w.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ')
    .replace(/(['’-])([a-zà-ÿ])/g, (_, p: string, c: string) => p + (p === '-' ? c.toUpperCase() : c));
}

/** Posibles duplicados de un gasto: mismo importe y moneda, fechas cercanas y mismo comercio (o sin comercio). */
export function findDuplicates(
  candidate: Pick<Expense, 'amount' | 'currency' | 'spent_at'> & { id?: string; merchant?: string | null },
  expenses: Expense[],
  merchantName: (e: Expense) => string | null,
  days = 2,
): Expense[] {
  const t = Date.parse(candidate.spent_at);
  const norm = candidate.merchant ? normalizeMerchant(candidate.merchant) : '';
  return expenses
    .filter((e) => {
      if (e.id === candidate.id || e.deleted_at || e.transfer_to) return false;
      if (e.currency !== candidate.currency || Math.abs(e.amount - candidate.amount) > 0.005) return false;
      if (Math.abs(Date.parse(e.spent_at) - t) > days * 86400000) return false;
      const other = merchantName(e);
      const otherNorm = other ? normalizeMerchant(other) : '';
      return !norm || !otherNorm || norm === otherNorm || norm.includes(otherNorm) || otherNorm.includes(norm);
    })
    .sort((a, b) => Math.abs(Date.parse(a.spent_at) - t) - Math.abs(Date.parse(b.spent_at) - t));
}

/* ------------------------------------------------------------------ */
/* Correos (.eml): se extrae el texto y los PDF adjuntos.             */
/* ------------------------------------------------------------------ */

export interface ParsedEmail {
  from: string | null;
  subject: string | null;
  date: string | null;
  text: string;
  /** PDF adjuntos, en base64. */
  pdfs: { name: string; base64: string }[];
}

interface Part {
  headers: Record<string, string>;
  body: string;
}

function splitHeaders(raw: string): Part {
  const idx = raw.search(/\r?\n\r?\n/);
  const head = idx < 0 ? raw : raw.slice(0, idx);
  const body = idx < 0 ? '' : raw.slice(idx).replace(/^\r?\n\r?\n/, '');
  const headers: Record<string, string> = {};
  let last = '';
  for (const line of head.split(/\r?\n/)) {
    if (/^\s/.test(line) && last) headers[last] += ' ' + line.trim();
    else {
      const m = /^([\w-]+):\s*(.*)$/.exec(line);
      if (m) {
        last = m[1].toLowerCase();
        headers[last] = m[2];
      }
    }
  }
  return { headers, body };
}

function param(header: string | undefined, name: string): string | null {
  if (!header) return null;
  const m = new RegExp(`${name}\\*?=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i').exec(header);
  return m ? (m[1] ?? m[2]) : null;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function b64ToBytes(b64: string): Uint8Array {
  const s = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const n =
      (B64.indexOf(s[i]) << 18) |
      (B64.indexOf(s[i + 1] ?? 'A') << 12) |
      ((i + 2 < s.length ? B64.indexOf(s[i + 2]) : 0) << 6) |
      (i + 3 < s.length ? B64.indexOf(s[i + 3]) : 0);
    out[o++] = (n >> 16) & 255;
    if (i + 2 < s.length) out[o++] = (n >> 8) & 255;
    if (i + 3 < s.length) out[o++] = n & 255;
  }
  return out.slice(0, o);
}

/** Bytes a texto. Sin TextDecoder (algunos motores JS del móvil), UTF-8 y Latin-1 a mano. */
export function decodeText(bytes: Uint8Array, charset: string | null = 'utf-8'): string {
  const cs = (charset ?? 'utf-8').toLowerCase().replace(/^us-ascii$/, 'utf-8');
  if (typeof TextDecoder !== 'undefined') {
    try {
      return new TextDecoder(cs).decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
  if (cs === 'utf-8' || cs === 'utf8') {
    try {
      return decodeURIComponent(Array.from(bytes, (x) => '%' + x.toString(16).padStart(2, '0')).join(''));
    } catch {
      // UTF-8 mal formado: se lee como Latin-1
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
}

const decodeCharset = decodeText;

function qpToBytes(s: string): Uint8Array {
  const text = s.replace(/=\r?\n/g, '');
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '=' && /^[0-9A-F]{2}$/i.test(text.slice(i + 1, i + 3))) {
      out.push(parseInt(text.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      // caracteres fuera de ASCII (correos mal formados): se codifican en UTF-8
      for (const b of new TextEncoder().encode(c)) out.push(b);
    }
  }
  return Uint8Array.from(out);
}

function decodeBody(part: Part): string {
  const enc = (part.headers['content-transfer-encoding'] ?? '').toLowerCase().trim();
  const charset = param(part.headers['content-type'], 'charset');
  if (enc === 'base64') return decodeCharset(b64ToBytes(part.body), charset);
  if (enc === 'quoted-printable') return decodeCharset(qpToBytes(part.body), charset);
  return part.body;
}

/** Cabeceras codificadas (=?UTF-8?B?...?= / =?UTF-8?Q?...?=). */
export function decodeHeader(v: string | undefined): string | null {
  if (!v) return null;
  return v
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (_, cs: string, kind: string, data: string) =>
      kind.toLowerCase() === 'b'
        ? decodeCharset(b64ToBytes(data), cs)
        : decodeCharset(qpToBytes(data.replace(/_/g, ' ')), cs),
    )
    .trim();
}

/** Texto visible de un HTML (sin estilos, scripts ni etiquetas). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h\d|table)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, '\t')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function walk(part: Part, acc: { plain: string[]; html: string[]; pdfs: ParsedEmail['pdfs'] }, depth = 0): void {
  if (depth > 8) return;
  const type = (part.headers['content-type'] ?? 'text/plain').toLowerCase();
  const boundary = param(part.headers['content-type'], 'boundary');
  if (type.startsWith('multipart/') && boundary) {
    const pieces = part.body.split(new RegExp(`\\r?\\n?--${boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:--)?\\s*\\r?\\n?`));
    for (const p of pieces) if (p.trim()) walk(splitHeaders(p), acc, depth + 1);
    return;
  }
  if (type.startsWith('message/rfc822')) return walk(splitHeaders(part.body), acc, depth + 1);
  const disposition = part.headers['content-disposition'] ?? '';
  const filename = param(disposition, 'filename') ?? param(part.headers['content-type'], 'name');
  if (type.startsWith('application/pdf') || (filename && /\.pdf$/i.test(filename))) {
    acc.pdfs.push({ name: decodeHeader(filename ?? undefined) ?? 'recibo.pdf', base64: part.body.replace(/\s+/g, '') });
    return;
  }
  if (/attachment/i.test(disposition)) return;
  if (type.startsWith('text/html')) acc.html.push(htmlToText(decodeBody(part)));
  else if (type.startsWith('text/')) acc.plain.push(decodeBody(part).trim());
}

/** Lee un correo guardado (.eml): remitente, asunto, fecha, texto y PDF adjuntos. */
export function parseEmail(raw: string): ParsedEmail {
  const top = splitHeaders(raw);
  const acc = { plain: [] as string[], html: [] as string[], pdfs: [] as ParsedEmail['pdfs'] };
  walk(top, acc);
  // el HTML suele traer las tablas del recibo completas; el texto plano a veces es un resumen
  const html = acc.html.join('\n\n').trim();
  const plain = acc.plain.join('\n\n').trim();
  const text = html.length > plain.length ? html : plain;
  return {
    from: decodeHeader(top.headers.from),
    subject: decodeHeader(top.headers.subject),
    date: top.headers.date ?? null,
    text: text.slice(0, 60000),
    pdfs: acc.pdfs,
  };
}

/** ¿Parece un correo guardado (.eml)? */
export function looksLikeEmail(text: string): boolean {
  const head = text.slice(0, 4000);
  return /^(from|received|return-path|mime-version|delivered-to|message-id):/im.test(head) && /^subject:/im.test(head);
}
