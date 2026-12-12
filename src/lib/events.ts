import type { TripEvent } from './types';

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
