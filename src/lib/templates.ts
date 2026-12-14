/**
 * Plantillas de gastos que se repiten (café, metro, alquiler...). Una
 * plantilla guarda los datos fijos de un gasto; al usarla se rellena el
 * formulario de un gasto nuevo y solo hace falta revisar y guardar. La fecha,
 * la hora, el lugar y el evento no se guardan: son los de cada vez.
 */
import type { LocalStore } from './store';
import type { ExpenseTemplate, GroupInfo, Split } from './types';

/** Datos del formulario que guarda una plantilla. */
export interface TemplateFields {
  name: string;
  amount: number | null;
  currency: string | null;
  category_id: string | null;
  merchant_name: string | null;
  note: string | null;
  share_group_id: string | null;
  paid_by: string | null;
  split: Split | null;
  spread_days: number | null;
  exclude_from_average: boolean | null;
}

const key = (name: string) => name.trim().toLowerCase();

/** Plantillas visibles: las más usadas primero; a igualdad, la usada más recientemente y por nombre. */
export function sortTemplates(templates: ExpenseTemplate[]): ExpenseTemplate[] {
  return templates
    .filter((x) => !x.deleted_at)
    .sort(
      (a, b) =>
        (b.uses ?? 0) - (a.uses ?? 0) ||
        (b.last_used_at ?? '').localeCompare(a.last_used_at ?? '') ||
        a.name.localeCompare(b.name),
    );
}

/** Plantilla con el mismo nombre (sin distinguir mayúsculas), si existe. */
export function findTemplate(store: LocalStore, name: string): ExpenseTemplate | undefined {
  const k = key(name);
  return k ? store.all('expense_templates').find((x) => key(x.name) === k) : undefined;
}

/**
 * Guarda los datos como plantilla. Si ya hay una con el mismo nombre se
 * actualiza (conserva cuántas veces se usó); si no, se crea.
 */
export function saveTemplate(store: LocalStore, fields: TemplateFields, newId: () => string): ExpenseTemplate {
  const name = fields.name.trim();
  if (!name) throw new Error('La plantilla necesita un nombre.');
  const clean: TemplateFields = {
    ...fields,
    name,
    merchant_name: fields.merchant_name?.trim() || null,
    note: fields.note?.trim() || null,
    // sin grupo, el reparto y quién pagó no tienen sentido
    paid_by: fields.share_group_id ? fields.paid_by : null,
    split: fields.share_group_id ? fields.split : null,
    spread_days: fields.spread_days && fields.spread_days > 1 ? fields.spread_days : null,
    exclude_from_average: fields.exclude_from_average || null,
  };
  const same = findTemplate(store, name);
  if (same) return store.update('expense_templates', same.id, clean)!;
  return store.insert('expense_templates', { id: newId(), ...clean, uses: 0, last_used_at: null });
}

/** Anota que se usó la plantilla (al guardar el gasto creado con ella). */
export function markTemplateUsed(store: LocalStore, id: string, now: Date = new Date()): void {
  const tpl = store.get('expense_templates', id);
  if (tpl && !tpl.deleted_at) store.update('expense_templates', id, { uses: (tpl.uses ?? 0) + 1, last_used_at: now.toISOString() });
}

/**
 * Grupo y reparto que aplica la plantilla: solo si sigues en el grupo y el
 * reparto menciona únicamente a miembros actuales.
 */
export function templateShare(
  tpl: Pick<ExpenseTemplate, 'share_group_id' | 'split' | 'paid_by'>,
  groups: GroupInfo[],
): { group: GroupInfo; split: Split | null; paidBy: string | null } | null {
  const group = tpl.share_group_id ? groups.find((g) => g.id === tpl.share_group_id) : undefined;
  if (!group) return null;
  const members = new Set(group.members.map((m) => m.user_id));
  const split = tpl.split && tpl.split.shares.every((s) => members.has(s.user_id)) ? tpl.split : null;
  const paidBy = tpl.paid_by && members.has(tpl.paid_by) ? tpl.paid_by : null;
  return { group, split, paidBy };
}
