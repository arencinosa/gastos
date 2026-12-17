import { formatMoney } from './money';
import { memberName, myShareIn } from './splits';
import { categoryName, t } from './i18n';
import type { Expense, GroupInfo } from './types';

/**
 * Avisos de gastos nuevos en un grupo. Se generan en el dispositivo al recibir
 * la sincronización: el servidor no puede leer el gasto (cifrado de extremo a
 * extremo), así que no puede redactar el aviso.
 */
export interface GroupAlert {
  key: string;
  groupId: string;
  /** Si el aviso es de un solo gasto, al tocarlo se abre. */
  expenseId: string | null;
  title: string;
  body: string;
}

export interface GroupAlertContext {
  me: string | null;
  groups: GroupInfo[];
  /** Grupos cuya clave ya tenía el dispositivo antes de sincronizar: los recién unidos descargan su historial sin avisar. */
  knownGroupIds: string[];
  now: Date;
}

/** Gastos más antiguos que esto no avisan (p. ej. al volver tras semanas sin conexión). */
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
/** Con más gastos nuevos que esto en un grupo, un solo aviso con el resumen. */
const MAX_SINGLE = 3;

/** Gastos que otro miembro acaba de añadir en un grupo que el dispositivo ya conocía. */
export function groupExpenseAlerts(fresh: Expense[], ctx: GroupAlertContext): GroupAlert[] {
  const known = new Set(ctx.knownGroupIds);
  const relevant = fresh.filter(
    (e) =>
      e.group_id &&
      known.has(e.group_id) &&
      !e.deleted_at &&
      e.owner_id &&
      e.owner_id !== ctx.me &&
      ctx.now.getTime() - Date.parse(e.created_at) < MAX_AGE_MS,
  );
  const byGroup = new Map<string, Expense[]>();
  for (const e of relevant) byGroup.set(e.group_id!, [...(byGroup.get(e.group_id!) ?? []), e]);

  const out: GroupAlert[] = [];
  for (const [groupId, list] of byGroup) {
    const group = ctx.groups.find((g) => g.id === groupId);
    if (!group) continue;
    const title = t('Nuevo gasto en «{name}»', { name: group.name });
    if (list.length > MAX_SINGLE) {
      out.push({
        key: `group:${groupId}:${list.map((e) => e.id).sort().join(',')}`,
        groupId,
        expenseId: null,
        title: t('Gastos nuevos en «{name}»', { name: group.name }),
        body: t('{n} gastos nuevos de otros miembros.', { n: list.length }),
      });
      continue;
    }
    for (const e of list.sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      const who = memberName(group, e.owner_id, ctx.me);
      const what = e.name || e.merchant_name || (e.category_snapshot ? categoryName(e.category_snapshot) : t('un gasto'));
      const amount = formatMoney(e.amount, e.currency);
      const mine = myShareIn(e, ctx.me, e.currency);
      const body = e.transfer_to
        ? t('{who} registró un pago de {amount}.', { who, amount })
        : mine
          ? t('{who} añadió «{what}» ({amount}). Tu parte: {x}.', { who, what, amount, x: formatMoney(mine, e.currency) })
          : t('{who} añadió «{what}» ({amount}).', { who, what, amount });
      out.push({ key: `expense:${e.id}`, groupId, expenseId: e.transfer_to ? null : e.id, title, body });
    }
  }
  return out;
}
