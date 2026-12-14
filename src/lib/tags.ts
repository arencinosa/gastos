import type { Expense } from './types';

/**
 * Etiquetas libres de los gastos (p. ej. #deducible, #trabajo). Van dentro del
 * contenido cifrado del gasto, como el resto de sus datos.
 */

const MAX_LEN = 40;

/** Clave para comparar: sin #, en minúsculas y sin acentos. */
export function tagKey(tag: string): string {
  return tag
    .replace(/^#+/, '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/** Una etiqueta limpia: sin # ni espacios (se cambian por guiones), o null si queda vacía. */
export function cleanTag(raw: string): string | null {
  const s = raw
    .replace(/^#+/, '')
    .trim()
    .replace(/[\s,;#]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_LEN);
  return s ? s : null;
}

/**
 * Lee las etiquetas de un texto como «#deducible #trabajo» o «deducible, trabajo».
 * Sin repetidas (sin distinguir mayúsculas ni acentos), en el orden escrito.
 */
export function parseTags(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of text.split(/[\s,;#]+/)) {
    const tag = cleanTag(part);
    if (!tag || seen.has(tagKey(tag))) continue;
    seen.add(tagKey(tag));
    out.push(tag);
  }
  return out;
}

/** Texto para editar las etiquetas: «#deducible #trabajo». */
export function formatTags(tags: string[] | null | undefined): string {
  return (tags ?? []).map((x) => `#${x}`).join(' ');
}

export function hasTag(e: Pick<Expense, 'tags'>, tag: string): boolean {
  const k = tagKey(tag);
  return !!e.tags?.some((x) => tagKey(x) === k);
}

/** Añade o quita una etiqueta del texto del formulario. */
export function toggleTagText(text: string, tag: string): string {
  const tags = parseTags(text);
  const k = tagKey(tag);
  const next = tags.some((x) => tagKey(x) === k) ? tags.filter((x) => tagKey(x) !== k) : [...tags, tag];
  return formatTags(next);
}

/**
 * Etiquetas usadas, de la más usada a la menos (a igualdad, por nombre).
 * Cada una se muestra como se escribió la vez más reciente.
 */
export function tagsInUse(expenses: Pick<Expense, 'tags' | 'deleted_at' | 'spent_at'>[]): { tag: string; count: number }[] {
  const byKey = new Map<string, { tag: string; count: number; last: string }>();
  for (const e of expenses) {
    if (e.deleted_at || !e.tags) continue;
    for (const tag of e.tags) {
      const k = tagKey(tag);
      if (!k) continue;
      const cur = byKey.get(k);
      if (!cur) byKey.set(k, { tag, count: 1, last: e.spent_at });
      else {
        cur.count++;
        if (e.spent_at > cur.last) {
          cur.tag = tag;
          cur.last = e.spent_at;
        }
      }
    }
  }
  return [...byKey.values()]
    .sort((a, b) => b.count - a.count || tagKey(a.tag).localeCompare(tagKey(b.tag)))
    .map(({ tag, count }) => ({ tag, count }));
}

/**
 * Separa la búsqueda en etiquetas («#deducible») y el resto del texto.
 * Así «#deducible taxi» busca los gastos con esa etiqueta que dicen «taxi».
 */
export function splitTagQuery(q: string): { tags: string[]; text: string } {
  const tags: string[] = [];
  const text = q
    .replace(/#([^\s#,;]+)/g, (_, t: string) => {
      tags.push(t);
      return ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
  return { tags, text };
}
