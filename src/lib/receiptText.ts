import { currencyForCountry } from './currencies';
import { normalizeMerchant } from './merchants';
import type { ReadingDoubt, ReceiptReading } from './receipts';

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
  /** Comercios que el usuario ya tiene (con lo aprendido de sus recibos): si uno sale en el recibo, es ese. */
  knownMerchants?: { name: string; aliases?: string[] | null }[];
  /** Líneas leídas con su sitio en la foto (alto relativo): el nombre suele ser la letra más grande de arriba. */
  ocrLines?: { text: string; box: { y: number; h: number } }[];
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

export function amountsIn(line: string): number[] {
  // "10 . 06" del OCR -> "10.06"
  const fixed = line.replace(/(\d)\s+([.,])\s*(\d{2})(?!\d)/g, '$1$2$3');
  return [...fixed.matchAll(AMOUNT)].map((m) => parseMoney(m[0])).filter((n): n is number => n != null);
}

const TOTAL_WORDS = words('grand[ -]?total|total|montant|importe|amount\\s+(due|paid|charged)|balance\\s+due|[àa]\\s+payer|a\\s+pagar|net\\s+[àa]\\s+payer|pay[ée]|cobrado|charged');
const NOT_TOTAL = words('sub[ -]?total|sous[ -]?total|tps|tvq|gst|hst|pst|qst|tax(es)?|taxe?s?|iva|tip|propina|pourboire|saving|savings|[ée]conomi|discount|rabais|descuento|change|monnaie|rendu|cambio|points?|items?|articles?|art[íi]culos');
/** Línea con la palabra del total («TOTAL», «Montant»…), sin ser subtotal, impuesto, propina… */
export function isTotalLabel(line: string): boolean {
  return TOTAL_WORDS.test(line) && (!NOT_TOTAL.test(line) || TAX_INCLUDED.test(line));
}
const TAX_INCLUDED = words('incl\\.?|inclus(es)?|included|incluid[oa]s?|ttc');
const PAYMENT_WORDS = words('visa|master\\s*card|mastercard|amex|american express|d[ée]bit|interac|cr[ée]dit|credit|card|tarjeta|carte|cash|efectivo|comptant|apple\\s*pay|google\\s*pay');

const TIP_WORDS = words('tip|gratuity|pourboire|propina');
/** Pagos con tarjeta: lo cobrado (con propina). El efectivo no, que puede llevar cambio. */
const CARD_WORDS = words('visa|master\\s*card|mastercard|amex|american express|d[ée]bit|interac|cr[ée]dit|credit|card|tarjeta|carte|apple\\s*pay|google\\s*pay');

/** Mayor importe de las líneas con esas palabras, y en qué línea está. */
function largest(lines: string[], re: RegExp, exclude: RegExp | null): { value: number; index: number } | null {
  let best: { value: number; index: number } | null = null;
  lines.forEach((l, i) => {
    if (!re.test(l)) return;
    // "Total (taxes incluses)" sí es el total; "Total TPS" no
    if (exclude && exclude.test(l) && !TAX_INCLUDED.test(l)) return;
    let nums = amountsIn(l);
    if (!nums.length && lines[i + 1]) nums = amountsIn(lines[i + 1]); // importe en la línea siguiente
    for (const n of nums.map(Math.abs)) if (!best || n > best.value) best = { value: n, index: i };
  });
  return best;
}

const SUBTOTAL_WORDS = words('sub[ -]?total|sous[ -]?total');
const TAX_WORDS = words('tps|tvq|gst|hst|pst|qst|tax(es)?|taxe?s?|iva|tva');
const round2 = (n: number) => Math.round(n * 100) / 100;
const near = (a: number, b: number) => Math.abs(a - b) <= 0.02;

/** Subtotal más impuestos, si el recibo los trae: lo que debería dar el total. */
function subtotalAndTaxes(lines: string[]): { sub: number; value: number; taxUnread: boolean } | null {
  const subLine = lines.find((l) => SUBTOTAL_WORDS.test(l) && amountsIn(l).length);
  if (!subLine) return null;
  const sub = Math.abs(amountsIn(subLine).pop()!);
  let taxTotal: number | null = null;
  let taxSum = 0;
  let taxRead = false;
  let taxUnread = false;
  for (const l of lines) {
    if (SUBTOTAL_WORDS.test(l) || TAX_INCLUDED.test(l) || !TAX_WORDS.test(l)) continue;
    const n = amountsIn(l).pop();
    if (n == null) {
      taxUnread = true;
      continue;
    }
    taxRead = true;
    // "Total Taxes 10,69" ya es la suma de las de encima
    if (TOTAL_WORDS.test(l)) taxTotal = Math.abs(n);
    else taxSum += Math.abs(n);
  }
  return { sub, value: round2(sub + (taxTotal ?? taxSum)), taxUnread: taxUnread && !taxRead };
}

/**
 * Letra de matriz de puntos: el 0 lleva un punto dentro y el OCR lo lee como 9
 * («2926-12-19 98:15», «6.995L» por 6.095). Las formas de un número cambiando
 * algunos 9 por 0 (como mucho 4 nueves: 16 formas).
 */
function zeroVariants(num: string): string[] {
  const nines = [...num].flatMap((c, i) => (c === '9' ? [i] : [])).slice(0, 4);
  const out: string[] = [];
  for (let mask = 0; mask < 1 << nines.length; mask++) {
    const chars = [...num];
    nines.forEach((pos, k) => {
      if (mask & (1 << k)) chars[pos] = '0';
    });
    out.push(chars.join(''));
  }
  return out;
}

/** b es a con algún 9 leído en lugar de un 0 («19.11» y «10.11»). */
function nineForZero(read: number, real: number): boolean {
  const a = read.toFixed(2);
  const b = real.toFixed(2);
  if (a.length !== b.length || a === b) return false;
  return [...a].every((c, i) => c === b[i] || (c === '9' && b[i] === '0'));
}

/**
 * Gasolina: lo que dan litros × precio por litro («6.095L AT $1.659/L»), con
 * cada forma de esos números si el OCR leyó algún 0 como 9.
 */
function fuelAmounts(lines: string[]): number[] {
  for (const l of lines) {
    const m = l.match(/(\d+[.,]\d{2,3})\s*L\b.*?(?:@|\bAT\b|\b[àa]\b|x)\s*\$?\s*(\d+[.,]\d{2,3})\s*\$?\s*\/\s*L\b/i);
    if (!m) continue;
    const out: number[] = [];
    for (const litres of zeroVariants(m[1].replace(',', '.')))
      for (const price of zeroVariants(m[2].replace(',', '.'))) {
        const n = round2(Number(litres) * Number(price));
        if (n > 0) out.push(n);
      }
    return out;
  }
  return [];
}

const CHANGE_WORDS = words('change|monnaie|rendu|cambio|vuelto|cash|comptant|efectivo|esp[èe]ces');

/**
 * Subtotal + impuestos = total entre todos los importes del recibo, sin mirar en
 * qué fila cayó cada uno: en una foto torcida el OCR pega a «TOTAL» el importe
 * de los impuestos. Vale el mayor importe si es la suma de otros dos y lo que se
 * leyó como total es una de las partes. Con pago en efectivo no (lo entregado
 * es el total más el cambio).
 */
function totalFromSum(lines: string[], read: number): number | null {
  if (!lines.some((l) => SUBTOTAL_WORDS.test(l)) || lines.some((l) => CHANGE_WORDS.test(l))) return null;
  const all = lines.flatMap(amountsIn).map(Math.abs).filter((n) => n > 0 && n < 100000);
  if (!all.length) return null;
  const max = Math.max(...all);
  if (near(read, max)) return null;
  const rest = [...all];
  rest.splice(rest.indexOf(max), 1);
  const i = rest.findIndex((n) => near(n, read));
  if (i < 0) return null;
  const others = rest.filter((_, j) => j !== i);
  return others.some((n) => near(n + read, max)) ? max : null;
}

/** Total del recibo, y si se puede dar por bueno (cuadra con el subtotal y los impuestos, o con lo cobrado). */
function findTotal(lines: string[]): { value: number; sure: boolean } | null {
  const found = totalFromLabels(lines);
  if (!found) return found;
  // gasolina: si litros × precio da casi lo mismo (una cifra distinta), el OCR leyó mal el importe
  // gasolina: si el total, cambiando algún 9 por 0, es lo que dan litros × precio, el OCR confundió el 0 punteado
  const fuel = fuelAmounts(lines);
  const real = fuel.find((n) => nineForZero(found.value, n));
  if (real != null && !fuel.some((n) => near(n, found.value))) return { value: real, sure: true };
  return found;
}

function totalFromLabels(lines: string[]): { value: number; sure: boolean } | null {
  const total = largest(lines, TOTAL_WORDS, NOT_TOTAL);
  // foto torcida: lo que quedó junto a «TOTAL» es una parte de la suma (los impuestos)
  if (total) {
    const sum = totalFromSum(lines, total.value);
    if (sum != null) return { value: sum, sure: true };
  }
  const card = largest(lines, CARD_WORDS, NOT_TOTAL);
  const tip = largest(lines, TIP_WORDS, null);
  const parts = subtotalAndTaxes(lines);
  const expected = parts?.value ?? null;
  // Total ilegible (p. ej. impreso en blanco sobre negro, como en Costco): el OCR
  // no lo lee o le pega el importe de otra fila (los impuestos). Un total menor
  // que el subtotal no puede ser: vale el subtotal más los impuestos.
  if (parts && (!total || total.value < parts.sub - 0.02)) {
    // la línea de impuestos se quedó sin importe y el del total es el suyo
    const value = total && parts.taxUnread ? round2(parts.sub + total.value) : parts.value;
    const paid = card ?? largest(lines, PAYMENT_WORDS, NOT_TOTAL);
    // el total sí se leyó en alguna parte (en otra fila, por la foto torcida): cuadra
    const seen = lines.some((l) => amountsIn(l).some((n) => near(Math.abs(n), value)));
    return { value, sure: seen || (paid != null && near(paid.value, value)) };
  }
  if (total && total.value > 0) {
    let base = total.value;
    // otra línea de total sí cuadra con el subtotal y los impuestos: es esa
    if (expected != null && !near(base, expected)) {
      const alt = lines.some(
        (l) => TOTAL_WORDS.test(l) && (!NOT_TOTAL.test(l) || TAX_INCLUDED.test(l)) && amountsIn(l).some((n) => near(Math.abs(n), expected)),
      );
      if (alt) base = expected;
    }
    const sure = expected == null || near(base, expected) || (card != null && near(card.value, base));
    // lo cobrado en la tarjeta incluye la propina
    if (card && card.value > base && card.value <= base * 1.5) return { value: card.value, sure };
    // propina después del total: se paga aparte
    if (tip && tip.index > total.index && tip.value < base) return { value: round2(base + tip.value), sure };
    return { value: base, sure };
  }
  const paid = largest(lines, PAYMENT_WORDS, NOT_TOTAL);
  if (paid && paid.value > 0) return { value: paid.value, sure: false };
  const all = lines.flatMap(amountsIn).map(Math.abs).filter((n) => n > 0 && n < 100000);
  return all.length ? { value: Math.max(...all), sure: false } : null;
}

/* ------------------------- arreglos del texto del OCR ------------------------- */

/**
 * Quita la basura que deja el OCR en los bordes de las líneas ("| Subtotal
 * 71,40 $ È"): signos sueltos y letras sueltas al principio o al final.
 */
export function cleanLine(line: string): string {
  let l = line.replace(/^[^\p{L}\p{N}$€£]+/u, '').replace(/[^\p{L}\p{N}$€£%)!.]+$/u, '');
  // una letra o signo suelto antes de una palabra: "ÿ Subtotal", "4 Cashier"
  l = l.replace(/^\S\s+(?=\p{L}{3})/u, '');
  // al final: un carácter suelto, o dos que no son letras ("71,40 $ È", "... E")
  for (let k = 0; k < 3; k++) {
    const m = /\s+(\S{1,2})$/u.exec(l);
    if (!m || /^[$€£%]$/.test(m[1]) || (m[1].length === 2 && /^\p{L}{2}$/u.test(m[1]))) break;
    l = l.slice(0, m.index).replace(/[^\p{L}\p{N}$€£%)!.]+$/u, '');
  }
  return l;
}

const MONEY_LINE = new RegExp(`${TOTAL_WORDS.source}|${NOT_TOTAL.source}|${PAYMENT_WORDS.source}`, 'iu');
const CARD_LAST4 = words('visa|master\\s*card|mastercard|amex|d[ée]bit|interac|carte|card|tarjeta');

/**
 * En recibos con el símbolo detrás ("82,09 $"), el OCR suele leer el "$" como
 * un 8 o un 5 y perder la coma: "82,098", "3578", "92805". En las líneas de
 * importes sin un importe válido se arregla el último número.
 */
export function repairAmounts(lines: string[]): string[] {
  const symbolAfter = lines.some((l) => /\d[.,]\d{2} ?[$€]/.test(l));
  const anyValid = lines.some((l) => MONEY_LINE.test(l) && amountsIn(l).length > 0);
  if (!symbolAfter && anyValid) return lines;
  return lines.map((l) => {
    if (!MONEY_LINE.test(l) || amountsIn(l).length) return l;
    const m = /(?<![\p{L}\d.,])(\d{1,6}(?:[.,]\d{2,3})?)( ?[$€S§])?$/u.exec(l);
    if (!m) return l;
    let num = m[1];
    if (!m[2]) {
      // número de tarjeta ("VISA 6785"), no un importe
      if (CARD_LAST4.test(l) && /^\d{4}$/.test(num)) return l;
      if (!/[85]$/.test(num)) return l;
      num = num.slice(0, -1); // el "$" leído como 8 o 5
    }
    if (/[.,]\d{3}$/.test(num)) return l;
    const digits = num.replace(/[.,]/g, '');
    if (!/[.,]\d{2}$/.test(num) && digits.length < 3) return l;
    const fixed = /[.,]\d{2}$/.test(num) ? num : `${digits.slice(0, -2)},${digits.slice(-2)}`;
    return `${l.slice(0, m.index)}${fixed} $`;
  });
}

/* ------------------------------ moneda y país ------------------------------ */

const CA_PROVINCES = 'QC|ON|BC|AB|MB|SK|NS|NB|NL|PE|YT|NT|NU|QU[ÉE]BEC|ONTARIO';
const CA_POSTAL = /\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\s?\d[ABCEGHJ-NPRSTV-Z]\d\b/;
/** Código postal canadiense como lo lee a veces el OCR: «O» por «0», «I» o «l» por «1» en las cifras. */
const CA_POSTAL_OCR = /\b([ABCEGHJ-NPRSTVXY])([\dOIl])([ABCEGHJ-NPRSTV-Z])\s?([\dOIl])([ABCEGHJ-NPRSTV-Z])([\dOIl])\b/g;
const ocrDigit = (c: string) => (c === 'O' ? '0' : c === 'I' || c === 'l' ? '1' : c);
/** Primer código postal canadiense, con al menos una cifra bien leída (para no tomar palabras por códigos). */
function caPostal(text: string): string | null {
  for (const m of text.matchAll(CA_POSTAL_OCR)) {
    if (/\d/.test(m[0])) return `${m[1]}${ocrDigit(m[2])}${m[3]} ${ocrDigit(m[4])}${m[5]}${ocrDigit(m[6])}`;
  }
  return null;
}
/** «Anjou, QC» al final de la línea o ante un código postal (aunque el OCR lo haya leído mal). */
const CA_CITY_PROVINCE = new RegExp(`\\p{L}{3},\\s*(${CA_PROVINCES})(?=\\s*$|\\s+[A-Za-z0-9]{3}\\s?[A-Za-z0-9]{3}\\b)`, 'mu');
const US_ZIP = /\b([A-Z][A-Za-z .'-]+?),?\s+(A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])\s+\d{5}(?:-\d{4})?\b/;

function findCountry(text: string): string | null {
  if (caPostal(text) || /\b(TPS|TVQ|GST\/HST|HST|QST)\b/.test(text) || /\bcanada\b/i.test(text)) return 'CA';
  if (CA_CITY_PROVINCE.test(text)) return 'CA';
  if (US_ZIP.test(text) || /\b(USA|United States)\b/.test(text)) return 'US';
  if (/\b(España|Espa[ñn]a|NIF|CIF)\b/.test(text)) return 'ES';
  if (/\b(M[ée]xico|RFC)\b/.test(text)) return 'MX';
  if (/\b(France|TVA|SIRET)\b/.test(text)) return 'FR';
  return null;
}

function findCity(lines: string[], country: string | null): string | null {
  for (const l of lines.slice(0, 15)) {
    // "28013 Madrid", "75001 Paris"
    const eu = country && ['ES', 'FR', 'MX', 'IT', 'DE'].includes(country) ? /^(\d{5})\s+([\p{L} .'-]{3,})$/u.exec(l) : null;
    if (eu) return tidyCity(eu[2]);
    const ca = new RegExp(`^(?:.*?\\d+[A-Za-z]?\\s+[^,]+,\\s*)?([A-Za-zÀ-ÿ .'-]{3,}?)[ ,]+(${CA_PROVINCES})\\b`, 'i').exec(l);
    if (ca) return tidyCity(ca[1]);
    const us = US_ZIP.exec(l);
    if (us) return tidyCity(us[1]);
  }
  return null;
}

const STREET_WORDS = words(
  'st|street|rue|ave|av|avenue|blvd|boul|boulevard|road|rd|drive|dr|chemin|ch|calle|c/|avenida|avda|plaza|pl|place|way|lane|ln|route|rte|highway|hwy|carrer|paseo|p[ºo]',
);

/** Pasa "5685 CHEMIN COTE DE NEIGES" a "5685 Chemin Cote De Neiges" (si viene todo en mayúsculas). */
function titleCase(s: string): string {
  return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase()) : s;
}

/** Calle y número del comercio, en las primeras líneas ("5685 Chemin Côte-des-Neiges", "Calle Mayor 12"). */
export function findStreet(lines: string[]): string | null {
  for (const raw of lines.slice(0, 15)) {
    const l = raw
      .replace(/[|_*=~]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[^\p{L}\p{N}]+/u, '')
      .replace(/^\p{L}\s+(?=\d)/u, '') // letra suelta del OCR delante: "o 5685 CHEMIN…"
      .replace(/[^\p{L}\p{N}.)]+$/u, '')
      // el OCR lee «St» como «Si» o «5t» al final de la calle ("2022 Stanley Si")
      .replace(/^(\d.*?\s)(?:S[il1|]|5t)\.?(?=,|$)/, '$1St');
    if (LINK.test(l) || amountsIn(l).length || /\d{3}[\s.-]\d{3}[\s.-]\d{4}/.test(l)) continue;
    if ((l.match(/\d/g) ?? []).length > 6) continue;
    // la línea de la ciudad ("4 MONTREAL, QC H3T 1Y8"), sin palabra de calle, no es la calle
    if (!STREET_WORDS.test(l) && (CA_POSTAL.test(l) || new RegExp(`\\b(${CA_PROVINCES})\\b`).test(l) || US_ZIP.test(l))) continue;
    const numberFirst = /^\d{1,6}[A-Za-z]?(?:-\d{1,5})?[\s,]+\p{L}{2,}/u.test(l);
    const numberLast = STREET_WORDS.test(l) && /^\p{L}/u.test(l) && /\s\d{1,5}[A-Za-z]?$/.test(l.replace(/,.*$/, ''));
    if (!numberFirst && !numberLast) continue;
    if (!numberLast && !STREET_WORDS.test(l) && !/,/.test(l)) {
      // "5685 Côte-des-Neiges": vale si la línea siguiente es la ciudad o el código postal
      const next = lines[lines.indexOf(raw) + 1] ?? '';
      if (!CA_POSTAL.test(next) && !US_ZIP.test(next) && !new RegExp(`\\b(${CA_PROVINCES})\\b`, 'i').test(next)) continue;
    }
    // si la ciudad viene en la misma línea ("..., Montréal, QC"), solo la calle
    // «8425, rue Notre-Dame»: la coma tras el número no separa la ciudad
    const parts = l.split(',');
    const street = (/\p{L}/u.test(parts[0]) ? parts[0] : `${parts[0]} ${parts[1] ?? ''}`).replace(/\s+/g, ' ').trim();
    if (street.length >= 5) return titleCase(street);
  }
  return null;
}

/** Código postal del recibo: Canadá ("H3T 1Y8"), EE. UU. (ZIP) o de 5 cifras delante de la ciudad (España, Francia, México). */
export function findPostalCode(text: string, country: string | null): string | null {
  const ca = caPostal(text);
  if (ca) return ca;
  const us = /\b[A-Z]{2}\s+(\d{5}(?:-\d{4})?)\b/.exec(text);
  if (us && US_ZIP.test(text)) return us[1];
  if (country && ['ES', 'FR', 'MX', 'IT', 'DE'].includes(country)) {
    const eu = /(?<![\d.,])(\d{5})\s+\p{L}{3,}/u.exec(text);
    if (eu) return eu[1];
  }
  return null;
}

function tidyCity(s: string): string | null {
  const c = s.replace(/^\d+\s+/, '').trim();
  if (c.length < 3 || /\d/.test(c)) return null;
  return c === c.toUpperCase() ? c.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase()) : c;
}

/** Moneda del recibo; null si nada la indica, para que el formulario la deduzca del lugar. */
function findCurrency(text: string, country: string | null, hints: TextHints): string | null {
  const code = /\b(CAD|USD|EUR|GBP|MXN|CHF|JPY|AUD)\b/.exec(text);
  if (code) return code[1];
  if (/\b(CA\$|C\$|CDN\$?)/.test(text)) return 'CAD';
  if (/\bUS\$/.test(text)) return 'USD';
  if (/MX\$/.test(text)) return 'MXN';
  // El país del recibo (código postal, TPS/TVQ…) manda sobre un símbolo suelto:
  // el OCR a veces lee como «€» una «C» o un «$».
  const byCountry = currencyForCountry(country);
  if (byCountry) return byCountry;
  const euro = /\d\s?€|€\s?\d/.test(text);
  const dollar = /\d\s?\$|\$\s?\d/.test(text);
  if (euro && !dollar) return 'EUR';
  if (/£\s?\d|\d\s?£/.test(text) && !dollar) return 'GBP';
  return currencyForCountry(hints.countryCode);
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
  // el OCR deja a veces espacios junto a los separadores: "13 / 12 / 2026"
  const sep = '\\s?[-/.]\\s?';
  for (const m of text.matchAll(new RegExp(`(?<!\\d)(20\\d{2})${sep}(\\d{1,2})${sep}(\\d{1,2})(?!\\d)`, 'g'))) add(ymd(+m[1], +m[2], +m[3]));
  for (const m of text.matchAll(new RegExp(`(?<![\\d/.-])(\\d{1,2})${sep}(\\d{1,2})${sep}(\\d{4}|\\d{2})(?!\\d)`, 'g'))) {
    const a = +m[1], b = +m[2], y = +m[3];
    const dmy = ymd(y, b, a), mdy = ymd(y, a, b);
    const ok = [dmy, mdy].filter((d): d is string => d != null && plausible(d, today));
    if (ok.length === 1) add(ok[0]);
    else if (ok.length === 2) add(preferDayFirst ? dmy : mdy);
    // "26/12/13": año de dos cifras delante (aaaa/mm/dd abreviado)
    else if (m[3].length === 2) add(ymd(a, b, y));
  }
  const word = '([A-Za-zÀ-ÿ]{3,10}\\.?)';
  const year = '(\\d{4}|\\d{2})(?!\\d)';
  // "13 déc. 2026", "13-DEC-26", "13 de diciembre de 2026"
  for (const m of text.matchAll(new RegExp(`(?<!\\d)(\\d{1,2})(?:er)?[\\s-]*(?:de\\s+)?${word}[\\s-]*(?:de\\s+)?,?\\s*${year}`, 'g'))) {
    const mo = monthOf(m[2]);
    if (mo) add(ymd(+m[3], mo, +m[1]));
  }
  // "Dec 13, 2026", "DEC 13 26"
  for (const m of text.matchAll(new RegExp(`\\b${word}[\\s-]*(\\d{1,2})(?:st|nd|rd|th)?,?[\\s-]+${year}`, 'g'))) {
    const mo = monthOf(m[1]);
    if (mo) add(ymd(+m[3], mo, +m[2]));
  }
  if (found.length) return found[0];
  // letra de matriz de puntos: «2926-12-19» es 2026 con el 0 leído como 9 (el día puede tener el mismo error: se marca para revisar)
  for (const m of text.matchAll(new RegExp(`(?<!\\d)(29\\d{2})${sep}(\\d{1,2})${sep}(\\d{1,2})(?!\\d)`, 'g'))) {
    const d = ymd(+('20' + m[1].slice(2)), +m[2], +m[3]);
    if (d && plausible(d, today)) return d;
  }
  // sin año: "13 DEC" o "Dec 13" (este año, o el pasado si aún no ha llegado)
  for (const m of text.matchAll(new RegExp(`(?<![\\d/.])(?:(\\d{1,2})[\\s-]*${word}|\\b${word}[\\s-]*(\\d{1,2}))(?![\\d/.:])`, 'g'))) {
    const mo = monthOf(m[2] ?? m[3]);
    const d = +(m[1] ?? m[4]);
    if (!mo) continue;
    const y = +today.slice(0, 4);
    const thisYear = ymd(y, mo, d);
    add(thisYear && plausible(thisYear, today) ? thisYear : ymd(y - 1, mo, d));
    if (found.length) return found[0];
  }
  return null;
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
  'relev[ée]|releue|statement|record|duplicata|duplicate|welcome|bienvenue?|bienvenid[oa]s?|receipt|re[çc]u|recibo|factura|facture|invoice|ticket|merci|thank|gracias|copie|copy|client|customer|caisse|cashier|cajer[oa]|tel|t[ée]l[ée]phone|phone|transaction|order|commande|pedido|table|serveur|server|date|heure|hora',
);
const LINK = /www\.|https?:|@/i;
const DANGLING = /(?<![\p{L}\d])(?:de|du|des|of|for|del|la|le|the|pour|para)\s*$/iu;
const ADDRESS = /^\d+[A-Za-z]?[\s,]+\S+|\b(st|street|rue|ave|av|avenue|blvd|boul|road|rd|calle|c\/|chemin|ch\.)\b\.?/i;

const BRANDS = new RegExp(
  `\\b(${['costco', 'esso', 'shell', 'petro-?canada', 'ultramar', 'couche-?tard', 'tim hortons', 'walmart', 'dollarama', 'jean coutu', 'pharmaprix', 'canadian tire', 'ikea', 'starbucks', "mcdonald'?s", 'provigo', 'loblaws', 'home depot'].join('|')})\\b`,
  'i',
);

/** Clave con la que se recuerda la dirección de un comercio: calle y código postal normalizados. */
export function addressKey(street: string | null | undefined, postal: string | null | undefined): string | null {
  if (!street || !postal) return null;
  const key = normalizeMerchant(`${street} ${postal}`);
  return key.length >= 8 ? `addr:${key}` : null;
}

function merchantAtAddress(street: string | null, postal: string | null, known: NonNullable<TextHints['knownMerchants']>): string | null {
  const key = addressKey(street, postal);
  return key ? (known.find((m) => m.aliases?.includes(key))?.name ?? null) : null;
}

/** ¿Puede esta línea ser el nombre del comercio? (no es dirección, teléfono, importe, saludo…) */
function merchantLike(l: string): boolean {
  const letters = (l.match(/\p{L}/gu) ?? []).length;
  if (letters < 3 || letters < l.replace(/\s/g, '').length * 0.5) return false;
  // título partido en dos líneas ("RELEVÉ DE" / "TRANSACTION"): la primera acaba en preposición
  if (DANGLING.test(l)) return false;
  return !(NOT_MERCHANT.test(l) || LINK.test(l) || amountsIn(l).length || ADDRESS.test(l) || TOTAL_WORDS.test(l) || CA_POSTAL.test(l) || US_ZIP.test(l));
}

const tidyMerchant = (l: string) => joinSplitWords(l.replace(/[*=_~]+/g, ' ').replace(/\s+/g, ' ').trim());

/** Palabras cortas que van en minúscula dentro de un nombre («Café de la Paix», «Pizza y Pasta»). */
const LOWER_PARTICLES = new Set(
  'a à al and au aux chez d da das de del della des di do dos du e el en et i la las le les lo los of on the to un una une van von y'.split(' '),
);

/**
 * Une una palabra que el lector partió en dos con un espacio («La Cant ina» →
 * «La Cantina»): en un nombre con mayúsculas iniciales, un trozo en minúscula
 * que no es una partícula va pegado a la palabra anterior.
 */
function joinSplitWords(l: string): string {
  const words = l.split(' ');
  // solo en nombres escritos con mayúsculas iniciales («Tim hortons» o «Pho bac» se dejan como están)
  if (words.filter((w) => /^\p{Lu}\p{Ll}/u.test(w)).length < 2) return l;
  const out: string[] = [];
  for (const w of words) {
    const prev = out[out.length - 1];
    // un trozo corto: las palabras de verdad en minúscula dentro de un nombre así son raras
    const fragment = /^\p{Ll}{1,3}$/u.test(w) && !LOWER_PARTICLES.has(w);
    // la anterior empieza en mayúscula y sigue en minúscula («Cant»), no es todo mayúsculas ni una sola letra
    if (prev && fragment && /^\p{Lu}\p{Ll}+$/u.test(prev)) out[out.length - 1] = prev + w;
    else out.push(w);
  }
  return out.join(' ');
}

/** Uno de los comercios del usuario escrito en las primeras líneas («COSTCO WHOLESALE #503» → «Costco»). */
function knownMerchantIn(lines: string[], known: NonNullable<TextHints['knownMerchants']>): string | null {
  const names = known
    .flatMap((m) => [m.name, ...(m.aliases ?? []).filter((a) => !a.startsWith('addr:'))].map((n) => ({ name: m.name, norm: normalizeMerchant(n) })))
    .filter((m) => m.norm.length >= 4)
    .sort((a, b) => b.norm.length - a.norm.length); // el más largo primero: «Metro Plus» antes que «Metro»
  for (const l of lines.slice(0, 15)) {
    const norm = ` ${normalizeMerchant(l)} `;
    // también con una palabra partida por el lector («La Cant ina» es «La Cantina»)
    const joined = norm.replace(/ /g, '');
    const hit = names.find((m) => norm.includes(` ${m.norm} `) || (m.norm.length >= 6 && joined === m.norm.replace(/ /g, '')));
    if (hit) return hit.name;
  }
  return null;
}

/**
 * La línea de letra más grande en la parte de arriba del recibo: el nombre o el
 * logo. Solo si destaca de verdad (un tercio más alta que la letra normal).
 */
function prominentLine(ocr: NonNullable<TextHints['ocrLines']>): string | null {
  const usable = ocr.filter((l) => l.text.trim() && l.box.h > 0);
  if (usable.length < 4) return null;
  const heights = usable.map((l) => l.box.h).sort((a, b) => a - b);
  const median = heights[Math.floor(heights.length / 2)];
  const top = Math.min(...usable.map((l) => l.box.y));
  const bottom = Math.max(...usable.map((l) => l.box.y + l.box.h));
  const limit = top + (bottom - top) * 0.3;
  const best = usable
    .filter((l) => l.box.y <= limit && merchantLike(tidyMerchant(l.text)))
    .sort((a, b) => b.box.h - a.box.h)[0];
  return best && best.box.h >= median * 1.33 ? tidyMerchant(best.text) : null;
}

/** Dominios que salen en los recibos y no son del comercio (pagos, redes, encuestas). */
const NOT_SHOP_DOMAIN = /facebook|instagram|twitter|tiktok|youtube|google|gmail|hotmail|outlook|yahoo|apple|paypal|moneris|square|clover|lightspeed|touchbistro|toasttab|shopify|givex|globalpay|interac|visa|mastercard|amex|survey|feedback|sondage|encuesta|tell|canada\.ca|gouv|gob\.|revenu/i;

/** La web del comercio impresa en el recibo («www.costco.ca» → «costco»). */
function domainName(text: string): string | null {
  for (const m of text.matchAll(/\b(?:www\.)?([a-z0-9][a-z0-9-]{2,30})\.(?:com|ca|qc\.ca|fr|es|mx|com\.mx|net|org|shop|store)\b/gi)) {
    if (NOT_SHOP_DOMAIN.test(m[0])) continue;
    return m[1].replace(/-/g, ' ');
  }
  return null;
}

/**
 * El comercio, por orden de confianza: el remitente (correos), uno que el
 * usuario ya tiene, la letra más grande de arriba, la línea que coincide con la
 * web impresa en el recibo, una cadena conocida, la primera línea que parece un
 * nombre y, si no hay ninguna, la web.
 */
function findMerchant(lines: string[], hints: TextHints): string | null {
  const from = hints.from?.replace(/<[^>]*>/g, '').replace(/"/g, '').trim();
  if (from) {
    const name = from
      .replace(/\b(receipts?|re[çc]us?|recibos?|no-?reply|noreply|notifications?|orders?|commandes?|billing|facturation|team|[ée]quipe)\b/gi, '')
      .replace(/[\s,.-]+$/, '')
      .trim();
    if (name.length >= 2 && !/@/.test(name)) return name;
  }
  const known = hints.knownMerchants?.length ? knownMerchantIn(lines, hints.knownMerchants) : null;
  if (known) return known;
  const prominent = hints.ocrLines ? prominentLine(hints.ocrLines) : null;
  if (prominent) return prominent;
  // la línea de arriba que coincide con la web del recibo («BOULANGERIE DUPONT» y www.boulangeriedupont.com)
  const domain = domainName(lines.join('\n'));
  const compact = (x: string) => normalizeMerchant(x).replace(/[^a-z0-9]/g, '');
  const byDomain = domain && lines.slice(0, 15).find((l) => merchantLike(l) && compact(l).length >= 3 && compact(domain).includes(compact(l)));
  if (byDomain) return tidyMerchant(byDomain);
  // la cabecera: el nombre que se repite más abajo o que va justo encima de la dirección
  const head = headCandidate(lines);
  if (head && head.score >= 2) return tidyMerchant(head.line);
  // cadenas cuyo nombre a menudo va en un logo que el OCR no lee como el primer renglón
  for (const l of lines.slice(0, 15)) {
    const brand = BRANDS.exec(l);
    if (brand) return brand[0];
  }
  // El OCR de una foto lee a veces el logo o una mancha como palabras sueltas cortas («Vof LT»). Se prefiere una
  // línea con una palabra de verdad (4 letras o más, con vocal); si no hay, la de la cabecera (p. ej. «IGA»).
  const realWord = (l: string) => (l.match(/\p{L}{4,}/gu) ?? []).some((w) => /[aeiouyàâäéèêëíïîóôöúùûü]/i.test(w));
  if (head && !realWord(head.line)) {
    const real = lines.slice(0, 8).find((l) => merchantLike(l) && realWord(l));
    if (real) return tidyMerchant(real);
  }
  if (head) return tidyMerchant(head.line);
  return domain;
}

const HEAD_STOPWORDS = new Set(['the', 'and', 'des', 'les', 'del', 'los', 'las', 'inc', 'ltd', 'ltée', 'ltee', 'cie', 'store', 'shop', 'magasin', 'tienda']);
const isAddressLine = (l: string) => ADDRESS.test(l) || CA_POSTAL.test(l) || US_ZIP.test(l);

/**
 * La línea de la cabecera (lo que va antes de la dirección) que más parece el
 * comercio, con su puntuación: +2 por cada palabra de su nombre que se repite más
 * abajo («ESSO COUCHE-TARD» … «Only Esso and Mobil», «Merci de votre visite chez
 * X»), +1 si va justo encima de la dirección, +1 si es la primera, −2 si lleva un
 * número de tienda («Anjou #1446», el nombre de la sucursal). A igualdad, la de
 * más arriba.
 */
function headCandidate(lines: string[]): { line: string; score: number } | null {
  const first = lines.slice(0, 12);
  const addr = first.findIndex(isAddressLine);
  const end = addr > 0 ? addr : Math.min(8, first.length);
  const below = lines.slice(addr > 0 ? addr + 1 : end).join('\n').toLowerCase();
  // justo encima de la dirección, sin contar separadores («*******»)
  let above = -1;
  for (let i = end - 1; i >= 0; i--) {
    if ((first[i].match(/\p{L}/gu) ?? []).length >= 3) {
      above = i;
      break;
    }
  }
  let best: { line: string; score: number } | null = null;
  let firstCandidate = true;
  for (let i = 0; i < end; i++) {
    const l = first[i];
    if (!merchantLike(l)) continue;
    const names = (l.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !HEAD_STOPWORDS.has(w));
    const repeated = new Set(names.filter((w) => new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, 'u').test(below)));
    let score = Math.min(2, repeated.size) * 2;
    if (addr > 0 && i === above) score += 1;
    if (firstCandidate) score += 1;
    if (/#\s*\d+/.test(l)) score -= 2;
    firstCandidate = false;
    if (!best || score > best.score) best = { line: l, score };
  }
  return best;
}

/* ------------------------------- reembolso -------------------------------- */

const REFUND_WORDS = words('refund(ed)?|return(ed)?|remboursement|rembours[ée]e?|retour|devoluci[óo]n|devuelto|reembolso|reintegro');
/**
 * Palabras de las condiciones de devolución que traen casi todos los recibos al
 * pie ("No se admiten devoluciones", "Retour accepté sous 30 jours",
 * "Return policy"): no dicen que la compra sea un reembolso.
 */
const REFUND_POLICY = words(
  'policy|politique|pol[íi]tica|conditions?|condiciones|days?|jours?|d[íi]as?|within|dans|sous|durante|plazo|' +
    'no|non|ne|aucun|ni|sin|sans|without|accept(ed|[ée]e?s?)?|admit(e|en)?|aceptan?|permitid[oa]s?|' +
    'keep|conserv(er|ez|e)|guard[ea]|required|requis|obligatoire|necesari[oa]|original|exchange|[ée]change|cambio|' +
    'only|seulement|solo|[úu]nicamente|please|veuillez|favor|www|http|valid|valable|v[áa]lid[oa]|may|peut|puede',
);

/**
 * Si el recibo es de un reembolso: un título con la palabra sola ("DEVOLUCIÓN",
 * "REFUND"), una línea con la palabra y un importe ("Remboursement 12,50 $") o
 * un total negativo. Las condiciones de devolución del pie no cuentan. En un
 * correo vale también el asunto ("Your refund from ...").
 */
function findRefund(lines: string[], subject?: string | null): boolean {
  if (subject && REFUND_WORDS.test(subject) && !REFUND_POLICY.test(subject)) return true;
  for (const l of lines) {
    if (TOTAL_WORDS.test(l) && !NOT_TOTAL.test(l) && amountsIn(l).some((n) => n < 0)) return true;
    if (!REFUND_WORDS.test(l) || REFUND_POLICY.test(l)) continue;
    const wordCount = (l.match(/\p{L}+/gu) ?? []).length;
    if (wordCount <= 3 || amountsIn(l).some((n) => n !== 0)) return true;
  }
  return false;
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

/** Lee el texto de un recibo y devuelve sus datos. */
export function parseReceiptText(raw: string, hints: TextHints): ReceiptReading {
  const text = raw.replace(/\r/g, '');
  const lines = text
    .split('\n')
    .map((l) => cleanLine(l.replace(/[ \t ]+/g, ' ').trim()))
    .filter(Boolean);
  const fixedLines = repairAmounts(lines);
  const all = [hints.subject ?? '', text].join('\n');
  const country = findCountry(all);
  const frenchOrSpanish = words('montant|merci|re[çc]u|taxes?|gracias|importe|fecha|tps|tvq').test(all) && !words('thank you|receipt|amount').test(all);
  const preferDayFirst = frenchOrSpanish || !['US', 'CA'].includes(country ?? hints.countryCode ?? '');
  const total = findTotal(fixedLines);
  const street = findStreet(text.split('\n').map((l) => l.trim()).filter(Boolean));
  const postal = findPostalCode(all, country);
  // un comercio cuya dirección ya se aprendió de otro recibo manda sobre lo que se deduce del texto
  const byAddress = hints.knownMerchants?.length ? merchantAtAddress(street, postal, hints.knownMerchants) : null;
  const merchant = byAddress ?? findMerchant(lines, hints);
  const date = findDate(all, hints.today, preferDayFirst);
  const doubts: ReadingDoubt[] = [];
  if (!total?.sure) doubts.push('total');
  // fecha con el año arreglado («2926» → 2026): el día puede traer el mismo error
  const yearRepaired = !!date && new RegExp(`(?<!\\d)29${date.slice(2, 4)}\\s?[-/.]`).test(all);
  if (!date || yearRepaired) doubts.push('date');
  if (!merchant) doubts.push('merchant');
  return {
    is_receipt: total != null,
    total: total?.value ?? null,
    currency: findCurrency(all, country, hints),
    date,
    time: findTime(text),
    merchant_raw: merchant,
    merchant,
    name: null,
    category: guessCategory(`${merchant ?? ''}\n${all}`),
    country_code: country,
    city: findCity(lines, country),
    // sin cleanLine, que quitaría el número del final ("Calle Mayor 12")
    address: street,
    postal_code: postal,
    is_refund: findRefund(fixedLines, hints.subject),
    doubts,
  };
}
