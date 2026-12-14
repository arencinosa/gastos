/**
 * Objetivos de ahorro: cuánto llevas, cuánto falta y si vas al ritmo de la
 * fecha límite. Lógica pura, sin dependencias de la interfaz.
 */
import { addDays } from './dates';
import { round2 } from './money';
import { daysBetween } from './spread';
import type { SavingsContribution, SavingsGoal } from './types';

/** Días medios de un mes, para pasar de días a meses. */
const MONTH_DAYS = 30.4375;

/** Días de «from» a «to» (0 si son el mismo día; negativo si «to» es anterior). */
const diff = (from: string, to: string) => daysBetween(from, to) - 1;

export type GoalTone = 'reached' | 'on_track' | 'behind' | 'overdue' | 'open';

export interface GoalStatus {
  saved: number;
  remaining: number;
  /** De 0 a 1. */
  fraction: number;
  reached: boolean;
  /** Aportado en el mes de "today". */
  thisMonth: number;
  /** Con fecha límite: días que quedan (negativo si ya pasó). */
  daysLeft: number | null;
  /** Con fecha límite: cuánto hay que apartar cada mes para llegar a tiempo. */
  perMonth: number | null;
  /** Con fecha límite: lo que deberías llevar hoy si ahorraras a ritmo constante. */
  expected: number | null;
  /** Sin fecha límite (o para comparar): fecha estimada al ritmo de aportes actual. */
  projected: string | null;
  tone: GoalTone;
}

export function totalSaved(contributions: SavingsContribution[]): number {
  return round2(contributions.reduce((s, c) => s + c.amount, 0));
}

/** Día en que empezó el objetivo: su creación o el primer aporte, lo que sea antes. */
export function goalStart(goal: Pick<SavingsGoal, 'created_at' | 'contributions'>): string {
  const created = goal.created_at.slice(0, 10);
  return goal.contributions.reduce((min, c) => (c.date < min ? c.date : min), created);
}

export function goalStatus(goal: SavingsGoal, today: string): GoalStatus {
  const saved = totalSaved(goal.contributions);
  const target = Math.max(0, goal.target);
  const remaining = round2(Math.max(0, target - saved));
  const reached = target > 0 && saved >= target;
  const fraction = target > 0 ? Math.min(1, Math.max(0, saved / target)) : 0;
  const month = today.slice(0, 7);
  const thisMonth = round2(goal.contributions.filter((c) => c.date.startsWith(month)).reduce((s, c) => s + c.amount, 0));

  const start = goalStart(goal);
  // ritmo real: lo ahorrado entre los meses transcurridos desde el inicio (al menos uno)
  const elapsedDays = Math.max(0, diff(start, today));
  const rate = saved / Math.max(1, elapsedDays / MONTH_DAYS);
  const projected =
    reached || saved <= 0 || rate <= 0 ? null : addDays(today, Math.ceil((remaining / rate) * MONTH_DAYS));

  let daysLeft: number | null = null;
  let perMonth: number | null = null;
  let expected: number | null = null;
  let tone: GoalTone = reached ? 'reached' : 'open';
  if (goal.deadline) {
    daysLeft = diff(today, goal.deadline);
    if (!reached) {
      perMonth = daysLeft > 0 ? round2(remaining / Math.max(1, daysLeft / MONTH_DAYS)) : remaining;
      const total = Math.max(1, diff(start, goal.deadline));
      expected = round2(target * Math.min(1, Math.max(0, elapsedDays / total)));
      if (daysLeft < 0) tone = 'overdue';
      else tone = saved + 0.005 >= expected ? 'on_track' : 'behind';
    }
  }
  return { saved, remaining, fraction, reached, thisMonth, daysLeft, perMonth, expected, projected, tone };
}

/** Activos primero (los más cercanos a su fecha límite antes), luego los conseguidos y los archivados. */
export function sortGoals(goals: SavingsGoal[], today: string): SavingsGoal[] {
  const rank = (g: SavingsGoal) => (g.archived ? 2 : goalStatus(g, today).reached ? 1 : 0);
  return [...goals].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') ||
      a.name.localeCompare(b.name),
  );
}

/** Aportes del más reciente al más antiguo. */
export function contributionsNewestFirst(goal: SavingsGoal): SavingsContribution[] {
  return [...goal.contributions].sort((a, b) => b.date.localeCompare(a.date));
}
