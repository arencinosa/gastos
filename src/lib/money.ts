import { lang, t } from './i18n';

export const COMMON_CURRENCIES = ['CAD', 'USD', 'EUR', 'MXN', 'GBP'];

const SYMBOLS: Record<string, string> = { CAD: '$', USD: 'US$', EUR: '€', GBP: '£', MXN: 'MX$' };

/** Redondeo a céntimos sin errores de coma flotante habituales. Igual para negativos (−1,005 → −1,01). */
export function round2(n: number): number {
  const r = Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100;
  return n < 0 && r !== 0 ? -r : r;
}

/** Importe con su moneda. whole: redondeado y sin decimales («unos 50 $»). */
export function formatMoney(amount: number, currency: string, opts: { whole?: boolean } = {}): string {
  const abs = Math.abs(amount);
  const [int, dec] = opts.whole ? [Math.round(abs).toFixed(0), ''] : abs.toFixed(2).split('.');
  // lo que redondea a cero no lleva signo («-0,00 €»)
  const sign = amount < 0 && /[1-9]/.test(int + dec) ? '-' : '';
  const sym = SYMBOLS[currency];
  if (lang() === 'en') {
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (dec ? `.${dec}` : '');
    return sym ? `${sign}${sym}${grouped}` : `${sign}${grouped} ${currency}`;
  }
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (dec ? `,${dec}` : '');
  return sym ? `${sign}${grouped} ${sym}` : `${sign}${grouped} ${currency}`;
}

/** Importe para escribir en un campo: «12,5» en español, «12.5» en inglés. */
export function amountInput(n: number): string {
  // 92.8 -> "92,80"; los enteros sin decimales
  const s = Number.isInteger(n) ? String(n) : n.toFixed(2);
  return lang() === 'en' ? s : s.replace('.', ',');
}

/** Número con todos sus decimales para un campo (p. ej. un tipo de cambio): «0,0417» en español, «0.0417» en inglés. */
export function decimalInput(n: number): string {
  const s = String(n);
  return lang() === 'en' ? s : s.replace('.', ',');
}

/** Ejemplo vacío para un campo de importe: «0,00» en español y francés, «0.00» en inglés. */
export function amountPlaceholder(): string {
  return lang() === 'en' ? '0.00' : '0,00';
}

/**
 * Acepta "12,50", "12.50", "1.234,56", "1,234.56" y, con `grouping` (por defecto), separadores de miles sin
 * decimales: "1.000", "1,234", "12.345.678". Un separador seguido de tres cifras es de miles, porque los importes
 * llevan como mucho dos decimales. Sin `grouping` (p. ej. porcentajes) "33.333" no es válido.
 */
export function parseAmount(input: string, { grouping = true }: { grouping?: boolean } = {}): number | null {
  let s = input.trim().replace(/\s| /g, '');
  if (!s) return null;
  if (grouping && /^-?\d{1,3}([.,])\d{3}(\1\d{3})*$/.test(s)) s = s.replace(/[.,]/g, '');
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma > -1) {
    s = s.replace(',', '.');
  }
  if (!/^-?\d+(\.\d{0,2})?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Importe en moneda principal; null si falta el tipo de cambio. */
export function toBase(amount: number, currency: string, base: string, rate: number | null): number | null {
  if (currency === base) return round2(amount);
  if (rate == null) return null;
  return round2(amount * rate);
}

/** «1 gasto», «3 gastos» (traducido). */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${t(n === 1 ? one : many)}`;
}
