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
  const have = new Set((ev.places ?? []).map((p) => placeKey(p)));
  const out = new Map<string, Place>();
  for (const e of expenses) {
    if (e.deleted_at || e.event_id !== ev.id) continue;
    const code = resolveCountryCode(e.country_code, e.country);
    if (e.country) {
      const country: Place = {
        kind: 'country', name: e.country, city: null, region: null, country: e.country,
        country_code: code, latitude: null, longitude: null,
      };
      if (!have.has(placeKey(country))) out.set(placeKey(country), country);
    }
    if (e.city) {
      const city: Place = {
        kind: 'city', name: e.city, city: e.city, region: e.region, country: e.country,
        country_code: code, latitude: e.latitude, longitude: e.longitude,
      };
      if (!have.has(placeKey(city))) out.set(placeKey(city), city);
    }
  }
  return [...out.values()];
}

export function placeKey(p: Place): string {
  const country = resolveCountryCode(p.country_code, p.country) ?? p.country ?? '';
  return `${p.kind}|${p.name.toLowerCase()}|${country.toLowerCase()}`;
}

export function placeLabel(p: Place): string {
  if (p.kind === 'country') return p.name;
  return [p.name, p.country].filter(Boolean).join(', ');
}
