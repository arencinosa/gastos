import { currencyForCountry } from './currencies';
import type { ReceiptReading } from './receipts';

/**
 * Datos de un recibo a partir de su texto (OCR, PDF o correo), con reglas y
 * sin servicios externos. Pensado para recibos en inglés, francés y español.
 */

export interface TextHints {
  today: string; // YYYY-MM-DD
  baseCurrency: string;
  /** País donde está el usuario, si se sabe. */
  countryCode?: string | null;
  /** Remitente y asunto, si viene de un correo. */
  from?: string | null;
  subject?: string | null;
}

/** Palabras completas también con acentos (el \b de JS solo entiende ASCII). */
function words(pattern: string, flags = 'i'): RegExp {
  return new RegExp(`(?<![\\p{L}\\d])(?:${pattern})(?![\\p{L}\\d])`, flags + 'u');
}

const AMOUNT = /(?<![\d.,])-?(?:\d{1,3}(?:[ ,. ]\d{3})+|\d+)[.,]\d{2}(?![\d])/g;

/** "1 234,56", "1,234.56", "12.50", "12,50" -> número. */
export function parseMoney(s: string): number | null {
  const t = s.replace(/[\s ]/g, '');
  const neg = t.startsWith('-');
  const digits = t.replace(/^-/, '');
  const dec = digits.slice(-3, -2);
  if (dec !== '.' && dec !== ',') return null;
  const n = Number(digits.slice(0, -3).replace(/[.,]/g, '') + '.' + digits.slice(-2));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

function amountsIn(line: string): number[] {
  // "10 . 06" del OCR -> "10.06"
  const fixed = line.replace(/(\d)\s+([.,])\s*(\d{2})(?!\d)/g, '$1$2$3');
  return [...fixed.matchAll(AMOUNT)].map((m) => parseMoney(m[0])).filter((n): n is number => n != null);
}

const TOTAL_WORDS = words('grand[ -]?total|total|montant|importe|amount\\s+(due|paid|charged)|balance\\s+due|[àa]\\s+payer|a\\s+pagar|net\\s+[àa]\\s+payer|pay[ée]|cobrado|charged');
const NOT_TOTAL = words('sub[ -]?total|sous[ -]?total|tps|tvq|gst|hst|pst|qst|tax(es)?|taxe?s?|iva|tip|propina|pourboire|saving|savings|[ée]conomi|discount|rabais|descuento|change|monnaie|rendu|cambio|points?|items?|articles?|art[íi]culos');
const TAX_INCLUDED = words('incl\\.?|inclus(es)?|included|incluid[oa]s?|ttc');
const PAYMENT_WORDS = words('visa|master\\s*card|mastercard|amex|american express|d[ée]bit|interac|cr[ée]dit|credit|card|tarjeta|carte|cash|efectivo|comptant|apple\\s*pay|google\\s*pay');

function findTotal(lines: string[]): number | null {
  const pick = (re: RegExp, exclude: RegExp | null) => {
    const found: number[] = [];
    lines.forEach((l, i) => {
      if (!re.test(l)) return;
      // "Total (taxes incluses)" sí es el total; "Total TPS" no
      if (exclude && exclude.test(l) && !TAX_INCLUDED.test(l)) return;
      let nums = amountsIn(l);
      if (!nums.length && lines[i + 1]) nums = amountsIn(lines[i + 1]); // importe en la línea siguiente
      found.push(...nums.map(Math.abs));
    });
    return found.length ? Math.max(...found) : null;
  };
  const total = pick(TOTAL_WORDS, NOT_TOTAL) ?? pick(PAYMENT_WORDS, NOT_TOTAL);
  if (total != null && total > 0) return total;
  const all = lines.flatMap(amountsIn).map(Math.abs).filter((n) => n > 0 && n < 100000);
  return all.length ? Math.max(...all) : null;
}

/* ------------------------------ moneda y país ------------------------------ */

const CA_PROVINCES = 'QC|ON|BC|AB|MB|SK|NS|NB|NL|PE|YT|NT|NU|QU[ÉE]BEC|ONTARIO';
const CA_POSTAL = /\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\s?\d[ABCEGHJ-NPRSTV-Z]\d\b/;
const US_ZIP = /\b([A-Z][A-Za-z .'-]+?),?\s+(A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])\s+\d{5}(?:-\d{4})?\b/;

function findCountry(text: string): string | null {
  if (CA_POSTAL.test(text) || /\b(TPS|TVQ|GST\/HST|HST|QST)\b/.test(text) || /\bcanada\b/i.test(text)) return 'CA';
  if (US_ZIP.test(text) || /\b(USA|United States)\b/.test(text)) return 'US';
  if (/\b(España|Espa[ñn]a|NIF|CIF)\b/.test(text)) return 'ES';
  if (/\b(M[ée]xico|RFC)\b/.test(text)) return 'MX';
  if (/\b(France|TVA|SIRET)\b/.test(text)) return 'FR';
  return null;
}

function findCity(lines: string[]): string | null {
  for (const l of lines.slice(0, 15)) {
    const ca = new RegExp(`^(?:.*?\\d+[A-Za-z]?\\s+[^,]+,\\s*)?([A-Za-zÀ-ÿ .'-]{3,}?)[ ,]+(${CA_PROVINCES})\\b`, 'i').exec(l);
    if (ca) return tidyCity(ca[1]);
    const us = US_ZIP.exec(l);
    if (us) return tidyCity(us[1]);
  }
  return null;
}

function tidyCity(s: string): string | null {
  const c = s.replace(/^\d+\s+/, '').trim();
  if (c.length < 3 || /\d/.test(c)) return null;
  return c === c.toUpperCase() ? c.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase()) : c;
}

function findCurrency(text: string, country: string | null, hints: TextHints): string {
  const code = /\b(CAD|USD|EUR|GBP|MXN|CHF|JPY|AUD)\b/.exec(text);
  if (code) return code[1];
  if (/€/.test(text)) return 'EUR';
  if (/£/.test(text)) return 'GBP';
  if (/\b(CA\$|C\$|CDN\$?)/.test(text)) return 'CAD';
  if (/\bUS\$/.test(text)) return 'USD';
  if (/MX\$/.test(text)) return 'MXN';
  return currencyForCountry(country) ?? currencyForCountry(hints.countryCode) ?? hints.baseCurrency;
}

/* --------------------------------- fecha ---------------------------------- */

const MONTHS: Record<string, number> = {
  jan: 1, janv: 1, january: 1, janvier: 1, ene: 1, enero: 1,
  feb: 2, fev: 2, fevr: 2, february: 2, fevrier: 2, febrero: 2,
  mar: 3, march: 3, mars: 3, marzo: 3,
  apr: 4, avr: 4, april: 4, avril: 4, abr: 4, abril: 4,
  may: 5, mai: 5, mayo: 5,
  jun: 6, june: 6, juin: 6, junio: 6,
  jul: 7, july: 7, juil: 7, juillet: 7, julio: 7,
  aug: 8, august: 8, aou: 8, aout: 8, ago: 8, agosto: 8,
  sep: 9, sept: 9, september: 9, septembre: 9, septiembre: 9, set: 9,
  oct: 10, october: 10, octobre: 10, octubre: 10,
  nov: 11, november: 11, novembre: 11, noviembre: 11,
  dec: 12, december: 12, decembre: 12, dic: 12, diciembre: 12,
};
const monthOf = (w: string) =>
  MONTHS[w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\.$/, '')] ?? null;

const pad = (n: number) => String(n).padStart(2, '0');
function ymd(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  const s = `${y}-${pad(m)}-${pad(d)}`;
  const t = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s ? s : null;
}

function plausible(day: string, today: string): boolean {
  const diff = (Date.parse(today) - Date.parse(day)) / 86400000;
  return diff >= -1 && diff <= 3 * 366;
}

export function findDate(text: string, today: string, preferDayFirst: boolean): string | null {
  const found: string[] = [];
  const add = (d: string | null) => {
    if (d && plausible(d, today)) found.push(d);
  };
  for (const m of text.matchAll(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) add(ymd(+m[1], +m[2], +m[3]));
  for (const m of text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/g)) {
    const a = +m[1], b = +m[2], y = +m[3];
    const dmy = ymd(y, b, a), mdy = ymd(y, a, b);
    if (dmy && !mdy) add(dmy);
    else if (mdy && !dmy) add(mdy);
    else if (dmy && mdy) {
      const ok = [dmy, mdy].filter((d) => plausible(d, today));
      if (ok.length === 1) add(ok[0]);
      else add(preferDayFirst ? dmy : mdy);
    }
  }
  const word = '([A-Za-zÀ-ÿ]{3,10}\\.?)';
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:er)?\\s+(?:de\\s+)?${word}\\s+(?:de\\s+)?(\\d{4})\\b`, 'g'))) {
    const mo = monthOf(m[2]);
    if (mo) add(ymd(+m[3], mo, +m[1]));
  }
  for (const m of text.matchAll(new RegExp(`\\b${word}\\s+(\\d{1,2}),?\\s+(\\d{4})\\b`, 'g'))) {
    const mo = monthOf(m[1]);
    if (mo) add(ymd(+m[3], mo, +m[2]));
  }
  return found[0] ?? null;
}

export function findTime(text: string): string | null {
  const m = /\b([01]?\d|2[0-3])[:h]([0-5]\d)(?::[0-5]\d)?\s*([ap]\.?\s?m\.?)?(?![\d])/i.exec(text);
  if (!m) return null;
  let h = +m[1];
  const ap = m[3]?.toLowerCase().replace(/[.\s]/g, '');
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  return `${pad(h)}:${m[2]}`;
}

/* -------------------------------- comercio -------------------------------- */

const NOT_MERCHANT = words(
  'welcome|bienvenue?|bienvenid[oa]s?|receipt|re[çc]u|recibo|factura|facture|invoice|ticket|merci|thank|gracias|copie|copy|client|customer|caisse|cashier|cajer[oa]|tel|t[ée]l[ée]phone|phone|transaction|order|commande|pedido|table|serveur|server|date|heure|hora',
);
const LINK = /www\.|https?:|@/i;
const ADDRESS = /^\d+[A-Za-z]?[\s,]+\S+|\b(st|street|rue|ave|av|avenue|blvd|boul|road|rd|calle|c\/|chemin|ch\.)\b\.?/i;

function findMerchant(lines: string[], hints: TextHints): string | null {
  const from = hints.from?.replace(/<[^>]*>/g, '').replace(/"/g, '').trim();
  if (from) {
    const name = from
      .replace(/\b(receipts?|re[çc]us?|recibos?|no-?reply|noreply|notifications?|orders?|commandes?|billing|facturation|team|[ée]quipe)\b/gi, '')
      .replace(/[\s,.-]+$/, '')
      .trim();
    if (name.length >= 2 && !/@/.test(name)) return name;
  }
  for (const l of lines.slice(0, 8)) {
    const letters = (l.match(/\p{L}/gu) ?? []).length;
    if (letters < 3 || letters < l.replace(/\s/g, '').length * 0.5) continue;
    if (NOT_MERCHANT.test(l) || LINK.test(l) || amountsIn(l).length || ADDRESS.test(l) || TOTAL_WORDS.test(l) || CA_POSTAL.test(l) || US_ZIP.test(l)) continue;
    return l.replace(/[*=_~]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return null;
}

/* ------------------------------- categoría -------------------------------- */

const CATEGORY_HINTS: [RegExp, string][] = [
  [words('caf[ée]|coffee|starbucks|tim hortons|second cup|espresso|latte|cappuccino|croissant|boulangerie|panader[íi]a|bakery'), 'Cafés'],
  [words('restaurant|resto|bistro|brasserie|pizzeria|pizza|sushi|grill|burger|mcdonald|a&w|subway|taquer[íi]a|cantina|serveur|server|table\\s*\\d|pourboire|propina|tip'), 'Restaurantes'],
  [words('bar|pub|saq|lcbo|bi[èe]re|beer|wine|vin|vino|cocktail'), 'Bebidas'],
  [words('iga|metro|maxi|provigo|loblaws|super\\s*c|walmart|costco|whole foods|trader joe|mercadona|carrefour|lidl|aldi|[ée]picerie|grocery|supermarch[ée]|supermercado|march[ée]|mercado'), 'Mercado'],
  [words('uber|lyft|taxi|stm|opus|ttc|presto|transit|metro card|gas|essence|gasolina|petro|shell|esso|ultramar|parking|stationnement|estacionamiento|via rail|amtrak|train|bus|autob[úu]s'), 'Transporte'],
  [words('air canada|westjet|porter|air transat|delta|united|american airlines|flair|iberia|vueling|ryanair|boarding|vol|flight|vuelo'), 'Vuelos'],
  [words('hotel|h[ôo]tel|motel|airbnb|booking\\.com|hostel|auberge|hostal|check-?in|nuit[ée]e|night|noche'), 'Alojamiento'],
  [words('museum|mus[ée]e|museo|tour|excursion|visite|visita'), 'Turismo'],
  [words('cin[ée]ma|cinema|cine|theatre|th[ée][âa]tre|teatro|concert|concierto|spectacle|netflix|spotify'), 'Entretenimiento'],
  [words('laundry|buanderie|lavander[íi]a|laverie|nettoyeur'), 'Lavandería'],
  [words('pharmacie|pharmacy|farmacia|jean coutu|pharmaprix|shoppers|uniprix|amazon|ikea|canadian tire|best buy|winners|simons|zara|h&m|dollarama'), 'Shopping'],
];

function guessCategory(text: string): string | null {
  for (const [re, name] of CATEGORY_HINTS) if (re.test(text)) return name;
  return null;
}

/** Lee el texto de un recibo y devuelve los datos con el mismo formato que la lectura con Claude. */
export function parseReceiptText(raw: string, hints: TextHints): ReceiptReading {
  const text = raw.replace(/\r/g, '');
  const lines = text
    .split('\n')
    .map((l) => l.replace(/[ \t ]+/g, ' ').trim())
    .filter(Boolean);
  const all = [hints.subject ?? '', text].join('\n');
  const country = findCountry(all);
  const frenchOrSpanish = words('montant|merci|re[çc]u|taxes?|gracias|importe|fecha|tps|tvq').test(all) && !words('thank you|receipt|amount').test(all);
  const preferDayFirst = frenchOrSpanish || !['US', 'CA'].includes(country ?? hints.countryCode ?? '');
  const total = findTotal(lines);
  const merchant = findMerchant(lines, hints);
  return {
    is_receipt: total != null,
    total,
    currency: findCurrency(all, country, hints),
    date: findDate(all, hints.today, preferDayFirst),
    time: findTime(text),
    merchant_raw: merchant,
    merchant,
    name: null,
    category: guessCategory(`${merchant ?? ''}\n${all}`),
    country_code: country,
    city: findCity(lines),
    is_refund: words('refund|remboursement|rembours[ée]|devoluci[óo]n|reembolso|retour').test(all),
  };
}
