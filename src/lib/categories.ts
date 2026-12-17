import { CATEGORIES_VERSION, CATEGORY_COLORS, CATEGORY_RENAMES, DEFAULT_CATEGORIES } from './defaults';
import { categoryName, type Lang } from './i18n';
import type { Category, CategoryKind, CategoryNames } from './types';
import type { LocalStore } from './store';

/** Crea las categorías por defecto si no hay ninguna. */
export function seedCategoriesIfEmpty(store: LocalStore, newId: () => string): void {
  if (store.all('categories', true).length) return;
  for (const c of DEFAULT_CATEGORIES) store.insert('categories', { id: newId(), archived: false, ...c });
  store.setSettings({ categoriesVersion: CATEGORIES_VERSION });
}

/**
 * Lleva una cuenta existente al juego de categorías actual: renombra las
 * antiguas equivalentes y añade las que falten, sin tocar las personalizadas.
 */
export function upgradeCategories(store: LocalStore, newId: () => string): boolean {
  if ((store.settings.categoriesVersion ?? 1) >= CATEGORIES_VERSION) return false;
  const key = (s: string) => s.trim().toLowerCase();
  const defaults = new Map(DEFAULT_CATEGORIES.map((d) => [key(d.name), d]));
  const existing = () => new Set(store.all('categories').map((c) => key(c.name)));
  for (const c of store.all('categories')) {
    const target = CATEGORY_RENAMES[key(c.name)];
    if (target && !existing().has(key(target))) {
      const d = defaults.get(key(target))!;
      store.update('categories', c.id, { name: d.name, icon: d.icon, kind: d.kind, sort_order: d.sort_order });
    }
  }
  // Las que la persona borró no vuelven; las nuevas van al final de su lista,
  // en el orden por defecto, para no desordenar la que ya tiene.
  const have = new Set(store.all('categories', true).map((c) => key(c.name)));
  let next = Math.max(-1, ...store.all('categories').filter((c) => c.kind !== 'income').map((c) => c.sort_order)) + 1;
  for (const d of DEFAULT_CATEGORIES) {
    if (have.has(key(d.name))) continue;
    const sort_order = d.kind === 'income' ? d.sort_order : next++;
    store.insert('categories', { id: newId(), archived: false, ...d, sort_order });
  }
  store.setSettings({ categoriesVersion: CATEGORIES_VERSION });
  return true;
}

/**
 * Crea una categoría al final de la lista y la devuelve. Si ya hay una con el
 * mismo nombre (sin distinguir mayúsculas), devuelve esa —restaurándola si
 * estaba archivada— en vez de duplicarla.
 */
export function addCategory(
  store: LocalStore,
  newId: () => string,
  input: { name: string; names?: CategoryNames | null; icon?: string | null; kind?: CategoryKind },
): Category | null {
  const name = input.name.trim();
  if (!name) return null;
  const all = store.all('categories');
  const same = all.find((c) => c.name.trim().toLowerCase() === name.toLowerCase() || categoryName(c).trim().toLowerCase() === name.toLowerCase());
  if (same) {
    if (same.archived) store.update('categories', same.id, { archived: false });
    return store.get('categories', same.id) ?? same;
  }
  return store.insert('categories', {
    id: newId(),
    name,
    names: input.names ?? null,
    icon: input.icon?.trim() || null,
    color: nextCategoryColor(all.length),
    sort_order: Math.max(-1, ...all.map((c) => c.sort_order)) + 1,
    archived: false,
    ...(input.kind === 'income' ? { kind: 'income' as const } : {}),
  });
}

/** Color que recibe la siguiente categoría nueva (va rotando por la paleta). */
export function nextCategoryColor(count: number): string {
  return CATEGORY_COLORS[count % CATEGORY_COLORS.length];
}

/** Solo las traducciones escritas (sin el español, que va en `name`); null si no hay ninguna. */
export function namesOf(typed: Partial<Record<Lang, string>>): CategoryNames | null {
  const out: CategoryNames = {};
  for (const l of ['en', 'fr'] as const) if (typed[l]?.trim()) out[l] = typed[l]!.trim();
  return Object.keys(out).length ? out : null;
}
