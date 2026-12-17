import { lang } from './i18n';

const pad = (n: number) => String(n).padStart(2, '0');

/** Fecha local YYYY-MM-DD de un instante. */
export function localDay(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Mes local YYYY-MM de un instante. */
export function localMonth(iso: string | Date): string {
  return localDay(iso).slice(0, 7);
}

export function localTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function isValidDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function isValidTime(s: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

/** Combina día y hora locales en un ISO. */
export function combineLocal(day: string, time: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm).toISOString();
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y, m - 1, d + n));
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_LONG = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];
const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MONTHS_LONG_FR = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];
const WEEKDAYS_FR = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (lang() === 'en') return `${WEEKDAYS_EN[dt.getDay()]}, ${MONTHS_EN[m - 1]} ${d}, ${y}`;
  if (lang() === 'fr') return `${WEEKDAYS_FR[dt.getDay()]} ${d} ${MONTHS_FR[m - 1]} ${y}`;
  return `${WEEKDAYS[dt.getDay()]} ${d} ${MONTHS[m - 1]} ${y}`;
}

/** El mes `n` meses antes o después («2026-12», -1 → «2026-11»). */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Días de un mes: del 1 al último, o hasta hoy si es el mes en curso. */
export function monthDays(month: string, today: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  const last = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  return { from: `${month}-01`, to: today.startsWith(month) ? today : last };
}

export function formatMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const long = lang() === 'en' ? MONTHS_LONG_EN : lang() === 'fr' ? MONTHS_LONG_FR : MONTHS_LONG;
  return `${long[m - 1]} ${y}`;
}

export function formatRange(start: string, end: string): string {
  const [ys, ms, ds] = start.split('-').map(Number);
  const [ye, me, de] = end.split('-').map(Number);
  if (lang() === 'en') {
    const M = MONTHS_EN;
    if (ys === ye && ms === me) return `${M[me - 1]} ${ds}–${de}, ${ye}`;
    if (ys === ye) return `${M[ms - 1]} ${ds} – ${M[me - 1]} ${de}, ${ye}`;
    return `${M[ms - 1]} ${ds}, ${ys} – ${M[me - 1]} ${de}, ${ye}`;
  }
  const M = lang() === 'fr' ? MONTHS_FR : MONTHS;
  if (ys === ye && ms === me) return `${ds}–${de} ${M[me - 1]} ${ye}`;
  if (ys === ye) return `${ds} ${M[ms - 1]} – ${de} ${M[me - 1]} ${ye}`;
  return `${ds} ${M[ms - 1]} ${ys} – ${de} ${M[me - 1]} ${ye}`;
}

/** Día corto sin año («13 dic»): para filas fuera de la lista por fecha. Añade el año si no es el actual. */
export function formatShortDay(day: string, today = localDay(new Date())): string {
  const [y, m, d] = day.split('-').map(Number);
  const year = String(y) === today.slice(0, 4) ? '' : ` ${y}`;
  if (lang() === 'en') return `${MONTHS_EN[m - 1]} ${d}${year ? ',' + year : ''}`;
  if (lang() === 'fr') return `${d} ${MONTHS_FR[m - 1]}${year}`;
  return `${d} ${MONTHS[m - 1]}${year}`;
}

/** Mes abreviado sin año («dic», «Dec», «déc.»), para los ejes de los gráficos. */
export function formatShortMonth(month: string): string {
  const m = Number(month.slice(5, 7));
  const names = lang() === 'en' ? MONTHS_EN : lang() === 'fr' ? MONTHS_FR : MONTHS;
  return names[m - 1];
}

/** Tramo corto sin año («1–14 nov», «Nov 1–14»). Si cruza meses o años, como formatRange. */
export function formatShortRange(start: string, end: string): string {
  const [ys, ms, ds] = start.split('-').map(Number);
  const [ye, me, de] = end.split('-').map(Number);
  if (ys !== ye || ms !== me) return formatRange(start, end);
  const days = ds === de ? `${ds}` : `${ds}–${de}`;
  if (lang() === 'en') return `${MONTHS_EN[me - 1]} ${days}`;
  return `${days} ${(lang() === 'fr' ? MONTHS_FR : MONTHS)[me - 1]}`;
}
