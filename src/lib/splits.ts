import { t } from './i18n';
import { amountInput, round2 } from './money';
import type { Expense, GroupInfo, Split } from './types';

/**
 * Reparte un importe en céntimos de forma proporcional a los pesos, sin perder
 * ni sobrar céntimos (método del mayor resto).
 */
export function allocate(total: number, weights: { user_id: string; value: number }[]): Map<string, number> {
  const out = new Map<string, number>();
  const valid = weights.filter((w) => w.value > 0);
  if (!valid.length) return out;
  const sign = total < 0 ? -1 : 1;
  const cents = Math.round(Math.abs(total) * 100);
  const sum = valid.reduce((s, w) => s + w.value, 0);
  const raw = valid.map((w) => ({ id: w.user_id, exact: (cents * w.value) / sum }));
  const floor = raw.map((r) => ({ ...r, cents: Math.floor(r.exact + 1e-9) }));
  let left = cents - floor.reduce((s, r) => s + r.cents, 0);
  const order = [...floor].sort((a, b) => b.exact - b.cents - (a.exact - a.cents));
  for (const r of order) {
    if (left <= 0) break;
    r.cents++;
    left--;
  }
  for (const r of floor) out.set(r.id, (out.get(r.id) ?? 0) + (sign * r.cents) / 100);
  return out;
}

/** Parte de cada participante en un importe dado (en la misma moneda). */
export function shareAmounts(total: number, split: Split): Map<string, number> {
  if (split.mode === 'equal') return allocate(total, split.shares.map((s) => ({ user_id: s.user_id, value: 1 })));
  return allocate(total, split.shares);
}

export function equalSplit(userIds: string[]): Split {
  return { mode: 'equal', shares: userIds.map((user_id) => ({ user_id, value: 1 })) };
}

/** Error de validación del reparto, o null si es correcto. */
export function validateSplit(split: Split, amount: number): string | null {
  const shares = split.shares.filter((s) => s.value > 0);
  if (!shares.length) return t('Elige al menos una persona para repartir el gasto.');
  if (split.mode === 'percent') {
    const sum = round2(shares.reduce((s, x) => s + x.value, 0));
    if (Math.abs(sum - 100) > 0.01) return t('Los porcentajes suman {n} %, deben sumar 100 %.', { n: sum });
  }
  if (split.mode === 'exact') {
    const sum = round2(shares.reduce((s, x) => s + x.value, 0));
    if (Math.abs(sum - Math.abs(amount)) > 0.009)
      return t('Los importes suman {a}, deben sumar {b}.', { a: amountInput(round2(sum)), b: amountInput(round2(Math.abs(amount))) });
  }
  return null;
}

/** Importe en la moneda del grupo, con los datos que ya tiene el gasto. */
export function groupAmount(e: Expense, currency: string): number | null {
  if (e.currency === currency) return e.amount;
  if (e.base_currency === currency && e.amount_base != null) return e.amount_base;
  if (e.group_currency === currency && e.amount_group != null) return e.amount_group;
  if (e.event_currency === currency && e.amount_event != null) return e.amount_event;
  return null;
}

/** Fracción del gasto que corresponde a un usuario (1 si es un gasto personal). */
export function shareFraction(e: Expense, userId: string | null): number {
  if (e.transfer_to) return 0;
  if (!e.group_id) return 1;
  if (!e.split || !e.split.shares.length) return e.paid_by === userId ? 1 : 0;
  if (!userId || !e.amount) return 0;
  const mine = shareAmounts(e.amount, e.split).get(userId) ?? 0;
  return mine / e.amount;
}

/** ¿Cuenta este gasto para los totales personales del usuario? */
export function involvesMe(e: Expense, userId: string | null): boolean {
  return !e.transfer_to && (!e.group_id || shareFraction(e, userId) !== 0);
}

/** Parte del usuario en su moneda principal, o null si falta el tipo de cambio. */
export function myShareIn(e: Expense, userId: string | null, currency: string): number | null {
  const f = shareFraction(e, userId);
  if (f === 0) return 0;
  const v =
    e.base_currency === currency ? e.amount_base : e.currency === currency ? e.amount : groupAmount(e, currency);
  return v == null ? null : round2(v * f);
}

export interface GroupBalance {
  /** Positivo: le deben; negativo: debe. En la moneda del grupo. */
  net: Map<string, number>;
  /** Lo que pagó cada uno y lo que le corresponde de los gastos. */
  paid: Map<string, number>;
  owed: Map<string, number>;
  total: number;
  count: number;
  unconverted: number;
}

export function groupBalance(expenses: Expense[], group: Pick<GroupInfo, 'id' | 'base_currency'>): GroupBalance {
  const net = new Map<string, number>();
  const paid = new Map<string, number>();
  const owed = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  let total = 0;
  let count = 0;
  let unconverted = 0;
  for (const e of expenses) {
    if (e.deleted_at || e.group_id !== group.id || !e.paid_by) continue;
    const v = groupAmount(e, group.base_currency);
    if (v == null) {
      unconverted++;
      continue;
    }
    if (e.transfer_to) {
      add(net, e.paid_by, v);
      add(net, e.transfer_to, -v);
      continue;
    }
    total += v;
    count++;
    add(net, e.paid_by, v);
    add(paid, e.paid_by, v);
    const shares = e.split?.shares.length ? shareAmounts(v, e.split) : new Map([[e.paid_by, v]]);
    for (const [u, s] of shares) {
      add(net, u, -s);
      add(owed, u, s);
    }
  }
  const r = (m: Map<string, number>) => new Map([...m].map(([k, v]) => [k, round2(v)]));
  return { net: r(net), paid: r(paid), owed: r(owed), total: round2(total), count, unconverted };
}

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

/**
 * Transferencias para saldar las deudas: en cada paso, quien más debe paga a
 * quien más le deben. Como mucho n-1 transferencias.
 */
export function settleUp(net: Map<string, number>): Transfer[] {
  const debtors = [...net].filter(([, v]) => v < -0.004).map(([id, v]) => ({ id, v: Math.round(-v * 100) }));
  const creditors = [...net].filter(([, v]) => v > 0.004).map(([id, v]) => ({ id, v: Math.round(v * 100) }));
  const out: Transfer[] = [];
  for (;;) {
    debtors.sort((a, b) => b.v - a.v);
    creditors.sort((a, b) => b.v - a.v);
    const d = debtors[0];
    const c = creditors[0];
    if (!d || !c || d.v <= 0 || c.v <= 0) break;
    const x = Math.min(d.v, c.v);
    out.push({ from: d.id, to: c.id, amount: x / 100 });
    d.v -= x;
    c.v -= x;
    if (d.v <= 0) debtors.shift();
    if (c.v <= 0) creditors.shift();
  }
  return out;
}

export function memberName(group: GroupInfo | undefined, userId: string | null | undefined, me?: string | null): string {
  if (!userId) return '—';
  if (userId === me) return t('Tú');
  return group?.members.find((m) => m.user_id === userId)?.display_name || t('Alguien');
}
