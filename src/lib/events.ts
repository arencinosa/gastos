import { resolveCountryCode } from './countries';
import { EVENT_KINDS, PHOTO_FITS, type EventKind, type PhotoFit, type Expense, type Place, type TripEvent } from './types';
import { t } from './i18n';
import { plural } from './money';

/**
 * Evento sugerido para un gasto: el que contiene el día del gasto.
 * Si hay varios, el de rango más corto (el más específico).
 */
export function suggestEvent(events: TripEvent[], day: string): TripEvent | null {
  const matches = events.filter((e) => !e.deleted_at && e.start_date <= day && day <= e.end_date);
  if (!matches.length) return null;
  return matches.sort((a, b) => span(a) - span(b))[0];
}

function span(e: TripEvent): number {
  return Date.parse(e.end_date) - Date.parse(e.start_date);
}

export type EventStatus = 'upcoming' | 'active' | 'past';

export function eventStatus(e: TripEvent, today: string): EventStatus {
  if (today < e.start_date) return 'upcoming';
  if (today > e.end_date) return 'past';
  return 'active';
}

/** Importe de un gasto en la moneda del evento (o en la principal si el evento no tiene). */
export function eventAmount(e: Expense, ev: TripEvent): number | null {
  const cur = ev.base_currency;
  if (!cur || cur === e.base_currency) return e.amount_base;
  if (e.currency === cur) return e.amount;
  if (e.event_currency === cur && e.amount_event != null) return e.amount_event;
  return null;
}

/** Eventos cuyos gastos no cuentan en los totales globales. */
export function excludedEventIds(events: Iterable<TripEvent>): Set<string> {
  const out = new Set<string>();
  for (const ev of events) if (!ev.deleted_at && ev.exclude_from_global) out.add(ev.id);
  return out;
}

/** Gastos que cuentan en los totales globales: sin los de eventos excluidos. */
export function globalExpenses(expenses: Expense[], events: Iterable<TripEvent>): Expense[] {
  const out = excludedEventIds(events);
  return out.size ? expenses.filter((e) => !(e.event_id && out.has(e.event_id))) : expenses;
}

/** Eventos cuyos gastos no se muestran en la lista de Gastos. */
export function hiddenEventIds(events: Iterable<TripEvent>): Set<string> {
  const out = new Set<string>();
  for (const ev of events) if (!ev.deleted_at && ev.exclude_from_global && ev.hide_from_list) out.add(ev.id);
  return out;
}

/** Nombre de cada tipo de evento, en español (se traduce con t). */
export const EVENT_KIND_LABEL: Record<EventKind, string> = {
  business: 'Negocio',
  tourism: 'Turismo',
  vacation: 'Vacaciones',
  party: 'Fiesta',
  workshop: 'Taller',
  conference: 'Congreso',
  family: 'Familia',
  sport: 'Deporte',
};

/** Tipo del evento, o null si no tiene o es uno que esta versión no conoce. */
export function eventKind(ev: TripEvent): EventKind | null {
  return ev.kind && (EVENT_KINDS as readonly string[]).includes(ev.kind) ? ev.kind : null;
}

/** Nombre traducido del tipo del evento ('' si no tiene). */
export function eventKindLabel(ev: TripEvent): string {
  const k = eventKind(ev);
  return k ? t(EVENT_KIND_LABEL[k]) : '';
}

/** Tipos usados por los eventos (sin borrar), en el orden de EVENT_KINDS. */
export function usedEventKinds(events: Iterable<TripEvent>): EventKind[] {
  const used = new Set<EventKind>();
  for (const ev of events) {
    const k = !ev.deleted_at ? eventKind(ev) : null;
    if (k) used.add(k);
  }
  return EVENT_KINDS.filter((k) => used.has(k));
}

/** Nombre de cada encaje de foto, en español (se traduce con t). */
export const PHOTO_FIT_LABEL: Record<PhotoFit, string> = { cover: 'Rellenar', contain: 'Ajustar', stretch: 'Estirar' };

/** Encaje de la foto del evento; rellenar si no tiene o es uno desconocido. */
export function photoFit(ev: Pick<TripEvent, 'photo_fit'>): PhotoFit {
  return ev.photo_fit && (PHOTO_FITS as readonly string[]).includes(ev.photo_fit) ? ev.photo_fit : 'cover';
}

export function eventCurrency(ev: TripEvent, fallback: string): string {
  return ev.base_currency || fallback;
}

/** "16 días (15 noches) · 2 semanas y 2 días" */
export function durationSummary(start: string, end: string): string {
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  if (!Number.isFinite(days) || days < 1) return '';
  const nights = days - 1;
  const parts = [plural(days, 'día', 'días')];
  if (nights > 0) parts[0] += ` (${plural(nights, 'noche', 'noches')})`;
  if (days >= 7) {
    const w = Math.floor(days / 7);
    const r = days % 7;
    parts.push(r ? t('{w} y {d}', { w: plural(w, 'semana', 'semanas'), d: plural(r, 'día', 'días') }) : plural(w, 'semana', 'semanas'));
  }
  return parts.join(' · ');
}

/** Lugares de los gastos de un evento que aún no están en su lista. */
export function placesFromExpenses(ev: TripEvent, expenses: Expense[]): Place[] {
  const have = ev.places ?? [];
  const out: Place[] = [];
  const offer = (p: Place) => {
    if (!have.some((x) => samePlace(x, p)) && !out.some((x) => samePlace(x, p))) out.push(p);
  };
  for (const e of expenses) {
    if (e.deleted_at || e.event_id !== ev.id) continue;
    const code = resolveCountryCode(e.country_code, e.country);
    if (e.country) {
      offer({
        kind: 'country', name: e.country, city: null, region: null, country: e.country,
        country_code: code, latitude: null, longitude: null,
      });
    }
    if (e.city) {
      offer({
        kind: 'city', name: e.city, city: e.city, region: e.region, country: e.country,
        country_code: code, latitude: e.latitude, longitude: e.longitude,
      });
    }
  }
  return out;
}

export function placeKey(p: Place): string {
  const country = resolveCountryCode(p.country_code, p.country) ?? p.country ?? '';
  return `${p.kind}|${p.name.toLowerCase()}|${country.toLowerCase()}`;
}

/** Nombre sin acentos, mayúsculas ni signos, para comparar lugares escritos de distinta forma. */
function plainName(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function distanceKm(a: Place, b: Place): number | null {
  if (a.latitude == null || a.longitude == null || b.latitude == null || b.longitude == null) return null;
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** Hasta qué distancia del centro dos ciudades o regiones con nombre distinto se toman por la misma. */
const SAME_PLACE_KM: Record<Place['kind'], number> = { city: 25, region: 150, country: Infinity };

/**
 * Si dos lugares son el mismo aunque se escribieran en otro idioma o con otra
 * grafía («Valencia, España» y «Valence, Espagne»): mismo tipo y país (por su
 * código) y, además, el mismo nombre sin acentos, centros a pocos kilómetros o,
 * si a alguno le faltan coordenadas, nombres casi iguales.
 */
export function samePlace(a: Place, b: Place): boolean {
  if (a.kind !== b.kind) return false;
  const ca = resolveCountryCode(a.country_code, a.country);
  const cb = resolveCountryCode(b.country_code, b.country);
  if (ca && cb ? ca !== cb : plainName(a.country) !== plainName(b.country)) return false;
  if (a.kind === 'country') return !!(ca && cb) || plainName(a.name) === plainName(b.name);
  const na = plainName(a.name);
  const nb = plainName(b.name);
  if (na === nb) return true;
  const km = distanceKm(a, b);
  if (km != null) return km <= SAME_PLACE_KM[a.kind];
  return Math.min(na.length, nb.length) >= 5 && editDistance(na, nb) <= 2;
}

export function placeLabel(p: Place): string {
  if (p.kind === 'country') return p.name;
  return [p.name, p.country].filter(Boolean).join(', ');
}

/** Días en que se está en un lugar del evento: los suyos o, si no tiene, los del evento. */
export function placeRange(p: Place, ev: Pick<TripEvent, 'start_date' | 'end_date'>): { from: string; to: string } {
  return { from: p.from || ev.start_date, to: p.to || ev.end_date };
}

const KIND_RANK: Record<Place['kind'], number> = { city: 0, region: 1, country: 2 };

function rank(p: Place, ev: TripEvent): [number, number, number] {
  const r = placeRange(p, ev);
  return [p.from || p.to ? 0 : 1, Date.parse(r.to) - Date.parse(r.from), KIND_RANK[p.kind]];
}

/**
 * Lugares del evento en los que se está un día, del más probable al menos:
 * primero los que tienen fechas propias, luego el tramo más corto y, a igualdad,
 * la ciudad antes que la región y el país. Fuera de las fechas del evento solo
 * cuentan los lugares con fechas propias que cubran ese día.
 */
export function placesOnDay(ev: TripEvent, day: string): Place[] {
  return (ev.places ?? [])
    .filter((p) => {
      const r = placeRange(p, ev);
      return r.from <= day && day <= r.to;
    })
    .map((p) => ({ p, k: rank(p, ev) }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2])
    .map((x) => x.p);
}

/**
 * Lugar sugerido para un gasto del evento en un día. Si dos lugares empatan
 * (por ejemplo, dos ciudades sin fechas), se sugiere su país si es el mismo, y
 * si no, nada.
 */
export function suggestPlace(ev: TripEvent, day: string): Place | null {
  const all = placesOnDay(ev, day);
  if (!all.length) return null;
  const best = rank(all[0], ev);
  const tied = all.filter((p) => {
    const k = rank(p, ev);
    return k[0] === best[0] && k[1] === best[1] && k[2] === best[2];
  });
  const keys = new Set(tied.map(placeKey));
  if (keys.size === 1) return all[0];
  const countries = new Set(tied.map((p) => resolveCountryCode(p.country_code, p.country) ?? p.country ?? ''));
  const first = tied[0];
  if (countries.size !== 1 || !first.country) return null;
  return {
    kind: 'country', name: first.country, city: null, region: null, country: first.country,
    country_code: resolveCountryCode(first.country_code, first.country), latitude: null, longitude: null,
  };
}

/** Campos de lugar de un gasto a partir de un lugar (sin dirección ni código postal). */
export function placeFields(p: Place): Pick<Expense, 'city' | 'region' | 'country' | 'country_code' | 'latitude' | 'longitude'> {
  return {
    city: p.kind === 'city' ? p.name : null,
    region: p.region ?? (p.kind === 'region' ? p.name : null),
    country: p.country ?? (p.kind === 'country' ? p.name : null),
    country_code: p.country_code,
    latitude: p.latitude,
    longitude: p.longitude,
  };
}

/** El lugar de un gasto como lugar de evento (la ciudad, o la región, o el país), o null si no tiene. */
export function placeOf(
  e: Pick<Expense, 'city' | 'region' | 'country' | 'country_code'> & Partial<Pick<Expense, 'latitude' | 'longitude'>>,
): Place | null {
  const kind: Place['kind'] | null = e.city ? 'city' : e.region ? 'region' : e.country ? 'country' : null;
  if (!kind) return null;
  return {
    kind, name: (e.city ?? e.region ?? e.country)!, city: e.city, region: e.region, country: e.country,
    country_code: e.country_code, latitude: e.latitude ?? null, longitude: e.longitude ?? null,
  };
}
