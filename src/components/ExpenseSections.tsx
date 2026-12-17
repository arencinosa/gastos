import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from './Text';
import { formatDay } from '../lib/dates';
import { store } from '../lib/db';
import { categoryName, t } from '../lib/i18n';
import type { ListField } from '../lib/listFields';
import { buildSections, LIST_SORTS, type ListSection, type ListSort, type SortLookups } from '../lib/listSort';
import { formatMoney, plural } from '../lib/money';
import type { Expense } from '../lib/types';
import { ExpenseRow } from './ExpenseRow';
import { Chip, colors } from './ui';
import { Glyph, Icon, InlineIcon } from './Icon';
import { fs, tabularNums } from '../lib/theme';

/** Cómo agrupar a partir del almacén local; `mine` da el importe que suma cada sección. */
export function storeSortLookups(mine: (e: Expense) => number): SortLookups {
  return {
    group: (id) => store.group(id),
    event: (id) => store.get('events', id),
    category: (e) => {
      const c = store.get('categories', e.category_id) ?? e.category_snapshot ?? undefined;
      return c ? { name: categoryName(c), icon: c.icon } : undefined;
    },
    mine,
    labels: { personal: t('Personales'), noEvent: t('Sin evento'), noCategory: t('Sin categoría'), byAmount: t('Mayor importe primero') },
  };
}

export const sectionTitle = (s: ListSection) => (s.day ? formatDay(s.day) : (s.title ?? ''));

/**
 * Importes de la cabecera: lo confirmado y, aparte, lo que el banco aún tiene
 * pendiente («en camino»).
 */
export function sectionAmounts(s: ListSection, currency: string): { total: string; pending?: string } {
  const pending = Math.round(s.pending * 100) / 100;
  if (!pending) return { total: formatMoney(s.total, currency) };
  const confirmed = Math.round((s.total - pending) * 100) / 100;
  // todo pendiente: solo el icono de «en camino» y X, sin «0,00 $ +»
  return { total: confirmed ? formatMoney(confirmed, currency) : '', pending: formatMoney(pending, currency) };
}

/** Datos que ya dice la cabecera de la sección, para no repetirlos en cada fila. */
export const hiddenBySort = (sort: ListSort): ListField[] => (sort === 'event' ? ['event'] : sort === 'group' ? ['group'] : []);

/** Qué secciones están plegadas, recordado aparte para cada criterio de orden. */
export function useFolded(sort: ListSort, sections: ListSection[]) {
  const [folded, setFolded] = useState<Record<string, string[]>>({});
  const here = useMemo(() => new Set(folded[sort] ?? []), [folded, sort]);
  const set = (keys: string[]) => setFolded((f) => ({ ...f, [sort]: keys }));
  const allFolded = sections.length > 0 && sections.every((s) => here.has(s.key));
  return {
    isFolded: (key: string) => here.has(key),
    toggle: (key: string) => set(here.has(key) ? [...here].filter((k) => k !== key) : [...here, key]),
    allFolded,
    /** Pliega todas, o las despliega si ya lo estaban. */
    toggleAll: () => set(allFolded ? [] : sections.map((s) => s.key)),
  };
}

/** «Plegar todo» / «Desplegar todo»; nada si solo hay una sección. */
export function FoldAllButton({ fold, count }: { fold: ReturnType<typeof useFolded>; count: number }) {
  if (count < 2) return null;
  return (
    <Pressable onPress={fold.toggleAll} hitSlop={8} accessibilityRole="button">
      <Text style={{ color: colors.primary }}>{fold.allFolded ? t('Desplegar todo') : t('Plegar todo')}</Text>
    </Pressable>
  );
}

/**
 * Cabecera de una sección: tocarla la pliega o despliega. Plegada dice cuántos
 * gastos esconde. Con `onPress` (p. ej. al seleccionar) el título hace eso y
 * solo la flecha pliega.
 */
export function SectionHeader({
  title,
  count,
  total,
  pending,
  folded,
  onFold,
  emoji,
  prefix,
  onPress,
  checked,
}: {
  title: string;
  count: number;
  total: string;
  /** Lo pendiente en el banco, que no suma en `total`. */
  pending?: string;
  folded: boolean;
  onFold: () => void;
  prefix?: ReactNode;
  /** Icono del grupo, evento o categoría de la sección. */
  emoji?: string | null;
  onPress?: () => void;
  /** Solo en modo selección. */
  checked?: boolean;
}) {
  const selecting = checked !== undefined;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 18, paddingBottom: 8, paddingHorizontal: 2 }}>
      <Pressable
        onPress={onFold}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityState={{ expanded: !folded }}
        accessibilityLabel={folded ? t('Desplegar «{name}»', { name: title }) : t('Plegar «{name}»', { name: title })}
        style={{ width: 20 }}
      >
        <Icon name={folded ? 'chevronRight' : 'chevronDown'} size={16} color={colors.muted} strokeWidth={2.2} />
      </Pressable>
      <Pressable
        onPress={onPress ?? onFold}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked } : { expanded: !folded }}
        style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
      >
        {prefix}
        {emoji ? <Glyph emoji={emoji} size={16} color={colors.muted} /> : null}
        <Text style={{ fontSize: fs.xs, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase', color: colors.muted, flex: 1 }} numberOfLines={1}>
          {title}
          {folded ? (
            <Text style={{ fontWeight: '400', letterSpacing: 0, textTransform: 'none' }}> · {plural(count, 'gasto', 'gastos')}</Text>
          ) : null}
        </Text>
        <Text style={[{ fontSize: fs.xs, fontWeight: '500', color: colors.muted }, tabularNums]}>
          {total}
          {pending ? (
            <Text
              style={{ opacity: 0.6, fontStyle: 'italic' }}
              accessibilityLabel={t('{x} en camino', { x: pending })}
            >
              {total ? ' + ' : ''}
              <InlineIcon name="pending" size={12} />
              {` ${pending}`}
            </Text>
          ) : null}
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * Lista de gastos con «Ordenar por» y secciones plegables, para las pantallas
 * que la muestran dentro de una tarjeta (evento, grupo, desglose).
 */
export function ExpenseSections({
  expenses,
  sorts,
  value,
  currency,
  hide = [],
  showEvent = true,
  limit,
}: {
  expenses: Expense[];
  /** Criterios que tienen sentido aquí; el primero es el de partida. */
  sorts: ListSort[];
  /** Lo que suma cada gasto al total de su sección. */
  value: (e: Expense) => number;
  currency: string;
  hide?: ListField[];
  showEvent?: boolean;
  /** Como mucho estos gastos (los más recientes). */
  limit?: number;
}) {
  const [sort, setSort] = useState<ListSort>(sorts[0]);
  const sections = useMemo(() => {
    const recent = [...expenses].sort((a, b) => b.spent_at.localeCompare(a.spent_at));
    return buildSections(limit ? recent.slice(0, limit) : recent, sort, storeSortLookups(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, sort]);
  const fold = useFolded(sort, sections);
  if (!expenses.length) return null;
  const options = LIST_SORTS.filter((o) => sorts.includes(o.key));
  return (
    <View>
      {options.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
          <Text style={{ color: colors.muted }}>{t('Ordenar por')}</Text>
          {options.map((o) => (
            <Chip key={o.key} label={t(o.label)} selected={sort === o.key} onPress={() => setSort(o.key)} />
          ))}
        </ScrollView>
      ) : null}
      {sections.length > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 6 }}>
          <FoldAllButton fold={fold} count={sections.length} />
        </View>
      ) : null}
      {sections.map((s) => {
        const folded = fold.isFolded(s.key);
        return (
          <View key={s.key}>
            <SectionHeader
              title={sectionTitle(s)}
              emoji={s.day ? null : s.icon}
              count={s.data.length}
              {...sectionAmounts(s, currency)}
              folded={folded}
              onFold={() => fold.toggle(s.key)}
            />
            {folded
              ? null
              : s.data.map((e) => (
                  <ExpenseRow key={e.id} e={e} showEvent={showEvent} showDate={sort !== 'date'} hide={[...hide, ...hiddenBySort(sort)]} />
                ))}
          </View>
        );
      })}
    </View>
  );
}
