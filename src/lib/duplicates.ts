/**
 * Gastos posiblemente duplicados: el mismo recibo leído dos veces, dos cargos
 * iguales en un extracto o el mismo billete de avión anotado a mano y luego
 * importado del banco. Solo se avisa; el usuario decide.
 */
import { CURRENCIES } from './currencies';
import { localDay } from './dates';
import { normalizeMerchant } from './merchants';

/**
 * Por qué se parecen dos gastos:
 * - `exact`: mismo comercio, importe y moneda, y la misma hora (±2 minutos): casi seguro el mismo recibo.
 * - `same`: mismo importe y moneda, fechas cercanas (±2 días) y el mismo comercio (o sin comercio).
 * - `time`: el mismo comercio con pocos minutos de diferencia y un importe parecido (dos recibos de Uber).
 * - `route`: el mismo trayecto (YUL → CDG, Montreal → París) el mismo día, sea cual sea el importe.
 */
export type DuplicateReason = 'exact' | 'same' | 'time' | 'route';

export interface DupItem {
  id?: string;
  amount: number;
  currency: string;
  /** ISO con zona. */
  spent_at: string;
  /** false si no se sabe la hora (los movimientos del banco solo traen el día). */
  timeKnown?: boolean;
  merchant?: string | null;
  /** Nombre, nota o descripción: de aquí se saca el trayecto. */
  text?: string | null;
}

const DAY = 86400000;
/** Diferencia máxima entre dos recibos del mismo comercio para avisar por la hora. */
const CLOSE_MINUTES = 60;
/** Diferencia máxima de importe (relativa) en ese caso: la propina o un ajuste. */
const CLOSE_AMOUNT = 0.3;

const CURRENCY_CODES = new Set(CURRENCIES.map((c) => c.code));

function place(s: string): string {
  return normalizeMerchant(s).replace(/\b(vuelo|vol|flight|tren|train|bus|billete|boleto|billet|ticket|de|du|from)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Trayecto que aparece en un texto, normalizado ("yul>cdg"), o null.
 * Reconoce códigos de aeropuerto (YUL-CDG, YUL/CDG, YUL → CDG) y nombres con
 * flecha (Montreal → París, Madrid -> Lisboa).
 */
export function routeOf(text: string | null | undefined): string | null {
  if (!text) return null;
  for (const m of text.matchAll(/\b([A-Z]{3})\s*(?:-|–|—|→|->|=>|>|\/|\bto\b|\ba\b|\bà\b)\s*([A-Z]{3})\b/g)) {
    const [, a, b] = m;
    if (a === b || (CURRENCY_CODES.has(a) && CURRENCY_CODES.has(b))) continue; // USD/CAD no es un vuelo
    return `${a.toLowerCase()}>${b.toLowerCase()}`;
  }
  const m = text.match(/([\p{L}][\p{L} .'’]{1,40}?)\s*(?:→|->|=>|⇒|➔|➝|✈)\s*([\p{L}][\p{L} .'’]{1,40})/u);
  if (!m) return null;
  // del origen, la última palabra; del destino, la primera ("Vuelo Montreal → Paris CDG")
  const from = place(m[1]).split(' ').pop();
  const to = place(m[2]).split(' ')[0];
  return from && to && from !== to ? `${from}>${to}` : null;
}

function sameMerchant(a: string, b: string): boolean {
  return a === b || a.includes(b) || b.includes(a);
}

/** Por qué dos gastos parecen el mismo, o null si no se parecen. */
export function duplicateReason(a: DupItem, b: DupItem): DuplicateReason | null {
  if (a.amount < 0 !== b.amount < 0) return null; // un gasto y un reembolso no son el mismo
  const ta = Date.parse(a.spent_at);
  const tb = Date.parse(b.spent_at);
  const ma = a.merchant ? normalizeMerchant(a.merchant) : '';
  const mb = b.merchant ? normalizeMerchant(b.merchant) : '';
  const sameCurrency = a.currency === b.currency;

  const big = Math.max(Math.abs(a.amount), Math.abs(b.amount));
  const gap = big > 0 ? Math.abs(Math.abs(a.amount) - Math.abs(b.amount)) / big : 0;

  // en otra moneda el importe no se puede comparar; en la misma, no puede ser muy distinto
  const route = routeOf(a.text);
  if (route && route === routeOf(b.text) && localDay(a.spent_at) === localDay(b.spent_at) && (!sameCurrency || gap <= 0.5))
    return 'route';

  // dos movimientos del banco (sin hora): el mismo día; si no, ±2 días (el cargo llega después)
  const near = a.timeKnown === false && b.timeKnown === false ? localDay(a.spent_at) === localDay(b.spent_at) : Math.abs(ta - tb) <= 2 * DAY;
  if (sameCurrency && Math.abs(a.amount - b.amount) <= 0.005 && near) {
    const sameTime = a.timeKnown !== false && b.timeKnown !== false && Math.abs(ta - tb) <= 2 * 60000;
    if (ma && mb && sameMerchant(ma, mb) && sameTime) return 'exact';
    if (!ma || !mb || sameMerchant(ma, mb)) return 'same';
  }

  if (
    sameCurrency &&
    a.timeKnown !== false &&
    b.timeKnown !== false &&
    ma &&
    mb &&
    sameMerchant(ma, mb) &&
    Math.abs(ta - tb) <= CLOSE_MINUTES * 60000 &&
    gap <= CLOSE_AMOUNT
  )
    return 'time';
  return null;
}

export interface Duplicate<T> {
  item: T;
  reason: DuplicateReason;
}

/** Los parecidos a `candidate` dentro de `list`, primero los más cercanos en el tiempo. */
export function findSimilar<T>(candidate: DupItem, list: T[], toItem: (x: T) => DupItem | null): Duplicate<T>[] {
  const t = Date.parse(candidate.spent_at);
  const out: (Duplicate<T> & { gap: number })[] = [];
  for (const x of list) {
    const other = toItem(x);
    if (!other || (candidate.id && other.id === candidate.id)) continue;
    const reason = duplicateReason(candidate, other);
    if (reason) out.push({ item: x, reason, gap: Math.abs(Date.parse(other.spent_at) - t) });
  }
  return out.sort((a, b) => a.gap - b.gap).map(({ item, reason }) => ({ item, reason }));
}
