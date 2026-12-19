import { colors } from './theme';
import { t } from './i18n';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * El mismo tramo del mes anterior: del día 1 al mismo día del mes que `today`
 * (o al último día si el mes anterior es más corto). Así, a mitad de mes se compara
 * lo que llevas con lo que llevabas a estas alturas, no con el mes entero.
 */
export function previousMonthRange(today: string): { from: string; to: string } {
  const [y, m, d] = today.split('-').map(Number);
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const last = new Date(py, pm, 0).getDate();
  return { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(Math.min(d, last))}` };
}

/** Variación relativa (0.12 = +12 %). null si antes no había nada con qué comparar. */
export function changeOf(current: number, previous: number): number | null {
  if (!(previous > 0)) return null;
  return (current - previous) / previous;
}

export interface Delta {
  /** Texto corto: «▲ 12%», «▼ 5%», «=» o «nuevo». */
  text: string;
  color: string;
  /** Explicación para lectores de pantalla. */
  label: string;
}

/**
 * Cómo mostrar la diferencia con el periodo anterior. Gastar más se marca en rojo y
 * gastar menos en verde. Devuelve null si no hay nada que mostrar (ni antes ni ahora).
 */
export function deltaOf(current: number, previous: number): Delta | null {
  const change = changeOf(current, previous);
  if (change == null) {
    // antes hubo más reembolsos que gastos: no hay porcentaje que dar, pero tampoco es «nuevo»
    if (!(current > 0) || previous < 0) return null;
    return { text: t('nuevo'), color: colors.muted, label: t('No había gastos en el periodo anterior') };
  }
  const pct = Math.round(change * 100);
  if (pct === 0) return { text: '=', color: colors.muted, label: t('Igual que en el periodo anterior') };
  const n = Math.abs(pct);
  return pct > 0
    ? { text: `▲ ${n}%`, color: colors.danger, label: t('{n}% más que en el periodo anterior', { n }) }
    : { text: `▼ ${n}%`, color: colors.ok, label: t('{n}% menos que en el periodo anterior', { n }) };
}
