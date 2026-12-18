import { router } from 'expo-router';
import { SelectField } from '../../components/SelectField';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { Analysis, DeltaText } from '../../components/Analysis';
import { AssignSheet } from '../../components/AssignSheet';
import { showHint, showUndo } from '../../components/Hint';
import { BudgetBanner, CategoryBudgetBanner } from '../../components/Budget';
import { ExpenseRow } from '../../components/ExpenseRow';
import { FoldAllButton, hiddenBySort, SectionHeader, sectionAmounts, sectionTitle, storeSortLookups, useFolded } from '../../components/ExpenseSections';
import { Fab } from '../../components/Fab';
import { SyncBadge } from '../../components/SyncBadge';
import { Button, colors, EmptyState, GroupedRow, SearchField, styles } from '../../components/ui';
import { Icon, InlineIcon } from '../../components/Icon';
import { scopeValue, type Scope } from '../../lib/balances';
import { previousMonthRange, deltaOf } from '../../lib/compare';
import { addMonths, formatMonth, formatShortRange, localDay, localMonth, monthDays } from '../../lib/dates';
import { excludedEventIds, hiddenEventIds } from '../../lib/events';
import { buildSections, LIST_SORTS, type ListSort } from '../../lib/listSort';
import { setSyncedPrefs } from '../../lib/prefs';
import { store, useScreenStoreVersion } from '../../lib/db';
import { useSession } from '../../lib/session';
import { formatMoney, plural, round2 } from '../../lib/money';
import { myShareIn } from '../../lib/splits';
import { expandSpread } from '../../lib/spread';
import { restoreExpense, trashExpenses } from '../../lib/trash';
import { hasTag, splitTagQuery, tagKey, tagsInUse } from '../../lib/tags';
import type { Expense } from '../../lib/types';
import { categoryName, t } from '../../lib/i18n';
import { fs, radius, tabularNums } from '../../lib/theme';

/** «12,00 $ en camino»: lo que el banco aún no ha confirmado, aparte del total. */
function PendingLine({ value, currency, onPress }: { value: number; currency: string; onPress: () => void }) {
  if (!value) return null;
  return (
    <Text
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint={t('Muestra solo los gastos en camino')}
      style={{ fontSize: fs.xs, color: colors.muted, fontStyle: 'italic' }}
    >
      <InlineIcon name="pending" size={12} />
      {` ${t('{x} en camino', { x: formatMoney(value, currency) })}`}
    </Text>
  );
}

/** «2 sin convertir»: gastos que no cuentan en el total porque les falta el tipo de cambio. */
function UnconvertedLine({ n }: { n: number }) {
  if (!n) return null;
  return (
    <Text style={{ fontSize: fs.xs, color: colors.warn }}>
      <InlineIcon name="alert" size={12} color={colors.warn} />
      {` ${n === 1 ? t('1 gasto sin convertir, no incluido') : t('{n} gastos sin convertir, no incluidos', { n })}`}
    </Text>
  );
}

/** «‹ Noviembre 2026 ›»: cambia el mes del resumen, el análisis y la lista. */
function MonthSwitcher({ label, onPrev, onNext, onToday }: { label: string; onPrev?: () => void; onNext?: () => void; onToday?: () => void }) {
  const arrow = (icon: 'chevronLeft' | 'chevronRight', a11y: string, onPress?: () => void) => (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => ({ opacity: !onPress ? 0.3 : pressed ? 0.6 : 1, padding: 2 })}
    >
      <Icon name={icon} size={18} color={colors.primary} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
      {arrow('chevronLeft', t('Mes anterior'), onPrev)}
      <Text style={{ fontSize: fs.sm, fontWeight: '600', color: colors.text }} numberOfLines={1}>
        {label}
      </Text>
      {arrow('chevronRight', t('Mes siguiente'), onNext)}
      {onToday ? (
        <Pressable onPress={onToday} hitSlop={8} accessibilityRole="button">
          <Text style={{ fontSize: fs.xs, color: colors.primary, marginLeft: 4 }}>{t('Volver a este mes')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function ExpensesScreen() {
  const v = useScreenStoreVersion();
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  // solo los gastos que el banco aún tiene pendientes («en camino»)
  const [onlyPending, setOnlyPending] = useState(false);
  const showPending = () => {
    setOnlyPending(true);
    showHint(t('Gastos que el banco aún tiene pendientes: no suman en el total hasta que los confirme.'));
  };
  // mes que se mira: el resumen, el análisis y la lista son de ese mes
  const [month, setMonth] = useState(() => localMonth(new Date()));
  const [refreshing, setRefreshing] = useState(false);
  const { syncNow } = useSession();
  // selección de varios gastos para pasarlos a un evento o a un grupo
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [assignMode, setAssignMode] = useState<'event' | 'group' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // borrar pide un segundo toque; cualquier cambio en la selección lo anula
  const [confirmDelete, setConfirmDelete] = useState(false);
  const selecting = selected != null;
  const toggle = (ids: string[], on?: boolean) => {
    const next = new Set(selected ?? []);
    const add = on ?? !ids.every((id) => next.has(id));
    for (const id of ids) if (add) next.add(id);
    else next.delete(id);
    setSelected(next);
    setConfirmDelete(false);
  };
  const stopSelecting = () => {
    setSelected(null);
    setConfirmDelete(false);
  };
  // los seleccionados van a la papelera: se puede deshacer al momento o recuperarlos desde Ajustes
  const deleteSelected = () => {
    if (!selected?.size) return;
    if (!confirmDelete) return setConfirmDelete(true);
    const moved = trashExpenses(store, selected);
    stopSelecting();
    if (!moved.length) return;
    showUndo(
      moved.length === 1
        ? t('Gasto movido a la papelera')
        : t('{n} movidos a la papelera', { n: plural(moved.length, 'gasto', 'gastos') }),
      () => {
        for (const id of moved) restoreExpense(store, id);
      },
    );
  };
  // el resultado de la última acción se muestra unos segundos
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  const startSelecting = (id?: string) => {
    setNotice(null);
    setConfirmDelete(false);
    setSelected(new Set(id ? [id] : []));
  };
  const base = store.settings.baseCurrency;
  const sort: ListSort = store.settings.listSort ?? 'date';
  const analysisHidden = !!store.settings.analysisHidden;
  // análisis del mes elegido: tus gastos personales y tu parte de los compartidos
  const now = localDay(new Date());
  const thisMonth = now.slice(0, 7);
  const isCurrent = month >= thisMonth;
  const monthRange = monthDays(month, now);
  // el mismo tramo del mes anterior (del 1 al mismo día; el mes entero si es un mes pasado), para comparar
  const prevRange = previousMonthRange(monthRange.to);
  const monthLabel = isCurrent ? t('Este mes') : formatMonth(month);
  // buscar mira en todos los meses; si no, la lista es la del mes elegido
  const allMonths = !!(q.trim() || tag || onlyPending);
  const prevLabel = formatShortRange(prevRange.from, prevRange.to);
  const scope: Scope = { kind: 'me', userId: store.settings.userId };

  const { sections, monthTotal, monthPending, monthUnconverted, prevTotal, todayTotal, todayPending, todayUnconverted, tags, tagSummary, pendingCount, pendingSummary, firstMonth, hasAny } = useMemo(() => {
    // «#deducible taxi»: los gastos con esa etiqueta (o una que empiece así) que dicen «taxi»
    const query = splitTagQuery(q);
    const term = query.text.toLowerCase();
    const tagTerms = query.tags.map(tagKey);
    const events = store.all('events');
    const excluded = excludedEventIds(events);
    const hidden = hiddenEventIds(events);
    const all = store
      .all('expenses')
      .filter((e) => !e.transfer_to)
      .sort((a, b) => b.spent_at.localeCompare(a.spent_at));
    const matches = (e: Expense) => {
      if (onlyPending && !e.pending) return false;
      if (tag && !hasTag(e, tag)) return false;
      if (tagTerms.length && !tagTerms.every((k) => e.tags?.some((x) => tagKey(x).startsWith(k)))) return false;
      if (!term) return true;
      const hay = [
        e.name,
        store.get('merchants', e.merchant_id)?.name,
        store.get('categories', e.category_id)?.name,
        // también por el nombre que se ve en el idioma actual
        (() => {
          const c = store.get('categories', e.category_id);
          return c ? categoryName(c) : null;
        })(),
        store.get('events', e.event_id)?.name,
        store.group(e.group_id)?.name,
        e.note,
        ...(e.tags ?? []),
        e.city,
        e.country,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(term);
    };
    const today = localDay(new Date());
    // lo pendiente en el banco («en camino») se cuenta aparte
    let monthTotal = 0;
    let monthPending = 0;
    let todayTotal = 0;
    let todayPending = 0;
    let prevTotal = 0;
    // sin tipo de cambio no se pueden sumar: se cuentan aparte para avisar
    const monthUnconverted = new Set<string>();
    const todayUnconverted = new Set<string>();
    const prev = previousMonthRange(monthDays(month, today).to);
    const isIncome = (e: Expense) => store.get('categories', e.category_id)?.kind === 'income';
    // tus gastos personales y tu parte de los compartidos; los repartidos cuentan una parte en cada día
    const me = store.settings.userId;
    const mine = (e: Expense) => (isIncome(e) ? 0 : (myShareIn(e, me, base) ?? 0));
    for (const e of expandSpread(all)) {
      if (e.event_id && excluded.has(e.event_id)) continue;
      const unconverted = !isIncome(e) && myShareIn(e, me, base) == null;
      if (localMonth(e.spent_at) === month) {
        if (unconverted) monthUnconverted.add(e.id);
        if (e.pending) monthPending += mine(e);
        else monthTotal += mine(e);
      }
      const day = localDay(e.spent_at);
      if (day === today) {
        if (unconverted) todayUnconverted.add(e.id);
        if (e.pending) todayPending += mine(e);
        else todayTotal += mine(e);
      }
      if (day >= prev.from && day <= prev.to) prevTotal += mine(e);
    }
    const shown = all.filter(
      (e) => !(e.event_id && hidden.has(e.event_id)) && (allMonths || localMonth(e.spent_at) === month) && matches(e),
    );
    const pendingSummary = onlyPending
      ? { n: shown.length, total: round2(shown.reduce((sum, e) => sum + mine(e), 0)) }
      : null;
    const tagSummary = tag
      ? { n: shown.length, total: round2(shown.reduce((sum, e) => sum + mine(e), 0)) }
      : null;
    return {
      monthTotal: round2(monthTotal),
      monthPending: round2(monthPending),
      monthUnconverted: monthUnconverted.size,
      todayUnconverted: todayUnconverted.size,
      todayTotal: round2(todayTotal),
      todayPending: round2(todayPending),
      prevTotal: round2(prevTotal),
      tags: tagsInUse(all),
      tagSummary,
      pendingSummary,
      pendingCount: all.filter((e) => e.pending && !(e.event_id && hidden.has(e.event_id))).length,
      sections: buildSections(shown, sort, storeSortLookups(mine)),
      // hasta dónde se puede retroceder: el mes del gasto más antiguo
      firstMonth: all.length ? localMonth(all[all.length - 1].spent_at) : month,
      hasAny: all.length > 0,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, q, sort, tag, onlyPending, month]);
  const visibleIds = sections.flatMap((s) => s.data.map((e) => e.id));
  // secciones plegadas, por criterio de orden: tocar la cabecera las pliega o despliega
  const fold = useFolded(sort, sections);
  // una sección plegada se queda sin filas, pero conserva sus gastos para la cabecera
  const shownSections = sections.map((s) => ({ ...s, data: fold.isFolded(s.key) ? [] : s.data, all: s.data }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SectionList
        sections={shownSections}
        keyExtractor={(e) => e.id}
        // abajo queda sitio para los dos botones flotantes: la última fila se puede subir por encima
        contentContainerStyle={{ padding: 16, paddingBottom: 168, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View>
            <View style={styles.card}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <MonthSwitcher
                  label={monthLabel}
                  onPrev={month > firstMonth ? () => setMonth(addMonths(month, -1)) : undefined}
                  onNext={isCurrent ? undefined : () => setMonth(addMonths(month, 1))}
                  onToday={isCurrent ? undefined : () => setMonth(thisMonth)}
                />
                <SyncBadge />
              </View>
              <Text style={[{ fontSize: fs.display, fontWeight: '700', letterSpacing: -0.5, color: colors.text, marginTop: 2 }, tabularNums]}>
                {formatMoney(monthTotal, base)}
              </Text>
              <PendingLine value={monthPending} currency={base} onPress={showPending} />
              <UnconvertedLine n={monthUnconverted} />
              {prevTotal > 0 ? (
                <View style={{ flexDirection: 'row', gap: 4, alignItems: 'baseline', marginTop: 2 }}>
                  <DeltaText delta={deltaOf(round2(monthTotal + monthPending), prevTotal)} />
                  <Text style={{ fontSize: fs.xs, color: colors.muted }}>{t('vs. {range}', { range: prevLabel })}</Text>
                </View>
              ) : null}
              {isCurrent ? (
                <View style={{ marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }}>
                  <Text style={{ fontSize: fs.xs, color: colors.muted }}>{t('Hoy')}</Text>
                  <Text style={[{ fontSize: fs.md, fontWeight: '600', color: colors.text }, tabularNums]}>{formatMoney(todayTotal, base)}</Text>
                  <PendingLine value={todayPending} currency={base} onPress={showPending} />
                  <UnconvertedLine n={todayUnconverted} />
                </View>
              ) : null}
            </View>
            {/* los presupuestos son del mes en curso */}
            {isCurrent ? (
              <>
                <BudgetBanner />
                <CategoryBudgetBanner />
              </>
            ) : null}
            <View style={styles.card}>
              <Analysis
                expenses={store.all('expenses')}
                lookups={{ categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') }}
                currency={base}
                filter={{ ...monthRange, scope, excludeEvents: excludedEventIds(store.all('events')) }}
                compare={{ filter: { ...prevRange, scope, excludeEvents: excludedEventIds(store.all('events')) }, label: t('Mes anterior ({range})', { range: prevLabel }) }}
                valueOf={scopeValue(scope, base)}
                options={[
                  { dim: 'category', label: t('Categoría') },
                  { dim: 'merchant', label: t('Comercio') },
                  { dim: 'event', label: t('Evento') },
                  { dim: 'week', label: t('Semana') },
                  { dim: 'country', label: t('País') },
                ]}
                collapsed={analysisHidden}
                right={
                  <Pressable
                    onPress={() => store.setSettings({ analysisHidden: !analysisHidden })}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={analysisHidden ? t('Mostrar el análisis') : t('Ocultar el análisis')}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                      <Text style={{ color: colors.primary }}>{monthLabel}</Text>
                      <Icon name={analysisHidden ? 'chevronRight' : 'chevronDown'} size={16} color={colors.primary} />
                    </View>
                  </Pressable>
                }
                onOpen={(dim, key, label) =>
                  router.push({ pathname: '/breakdown', params: { dim, key, label, ...monthRange, scope: 'me' } })
                }
              />
            </View>
            <SearchField
              placeholder={t('Buscar nombre, comercio, categoría, evento, ciudad, #etiqueta…')}
              value={q}
              onChangeText={setQ}
              style={{ marginBottom: 8 }}
            />
            <SelectField
              label={t('Ordenar por')}
              value={sort}
              options={LIST_SORTS.map((o) => ({ value: o.key, label: t(o.label) }))}
              onChange={(v) => v && setSyncedPrefs(store, { listSort: v })}
            />
            {pendingCount || onlyPending ? (
              <SelectField
                label={t('Estado')}
                value={onlyPending ? 'pending' : null}
                noneLabel={t('Todos')}
                options={[{ value: 'pending' as const, label: `${t('En camino')} (${pendingCount})`, icon: 'pending' as const }]}
                onChange={(v) => setOnlyPending(v === 'pending')}
              />
            ) : null}
            {pendingSummary ? (
              <Text style={[styles.muted, { marginTop: 8 }]}>
                {t('En camino: {n} · {x}', {
                  n: plural(pendingSummary.n, 'gasto', 'gastos'),
                  x: formatMoney(pendingSummary.total, base),
                })}
              </Text>
            ) : null}
            {tags.length || tag ? (
              <SelectField
                label={t('Etiqueta')}
                value={tag ? tagKey(tag) : null}
                noneLabel={t('Todas')}
                options={[...tags.map((x) => x.tag), ...(tag && !tags.some((x) => tagKey(x.tag) === tagKey(tag)) ? [tag] : [])].map((x) => ({
                  value: tagKey(x),
                  label: `#${x}`,
                }))}
                onChange={(v) => setTag(v ? (tags.find((x) => tagKey(x.tag) === v)?.tag ?? tag) : null)}
              />
            ) : null}
            {tagSummary && tag ? (
              <Text style={[styles.muted, { marginTop: 8 }]}>
                {t('#{tag}: {n} · {x}', {
                  tag,
                  n: plural(tagSummary.n, 'gasto', 'gastos'),
                  x: formatMoney(tagSummary.total, base),
                })}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 }}>
              {selecting ? (
                <>
                  <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>
                    {t('{n} seleccionados', { n: selected.size })}
                  </Text>
                  <Pressable onPress={() => toggle(visibleIds)} hitSlop={8} accessibilityRole="button">
                    <Text style={{ color: colors.primary }}>
                      {visibleIds.length && visibleIds.every((id) => selected.has(id)) ? t('Ninguno') : t('Todos')}
                    </Text>
                  </Pressable>
                  <Pressable onPress={stopSelecting} hitSlop={8} accessibilityRole="button">
                    <Text style={{ color: colors.primary }}>{t('Cancelar')}</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <FoldAllButton fold={fold} count={sections.length} />
                  <View style={{ flex: 1 }} />
                  <Pressable onPress={() => startSelecting()} hitSlop={8} accessibilityRole="button">
                    <Text style={{ color: colors.primary }}>{t('Seleccionar')}</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        }
        renderSectionHeader={({ section }) => {
          const ids = section.all.map((e) => e.id);
          const all = selecting && ids.every((id) => selected.has(id));
          return (
            <SectionHeader
              title={sectionTitle(section)}
              emoji={section.day ? null : section.icon}
              count={ids.length}
              {...sectionAmounts(section, base)}
              folded={fold.isFolded(section.key)}
              onFold={() => fold.toggle(section.key)}
              prefix={selecting ? <Icon name={all ? 'squareCheck' : 'square'} size={18} color={all ? colors.primary : colors.muted} /> : null}
              onPress={selecting ? () => toggle(ids) : undefined}
              checked={selecting ? all : undefined}
            />
          );
        }}
        renderItem={({ item, index, section }) => (
          <GroupedRow first={index === 0} last={index === section.data.length - 1}>
            <ExpenseRow
              e={item}
              showDate={sort !== 'date'}
              hide={hiddenBySort(sort)}
              selected={selecting ? selected.has(item.id) : undefined}
              onPress={selecting ? () => toggle([item.id]) : undefined}
              onLongPress={selecting ? undefined : () => startSelecting(item.id)}
            />
          </GroupedRow>
        )}
        ListEmptyComponent={
          q || tag || onlyPending ? (
            <EmptyState icon="search" title={t('Nada coincide con la búsqueda')} text={t('Prueba con otras palabras o quita el filtro.')} />
          ) : (
            !hasAny ? (
              <EmptyState icon="receipt" title={t('Aún no hay gastos')} text={t('Pulsa + para registrar el primero.')} />
            ) : (
              <EmptyState icon="receipt" title={t('Sin gastos en {month}', { month: formatMonth(month) })} text={t('Usa las flechas de arriba para ver otro mes.')} />
            )
          )
        }
        stickySectionHeadersEnabled={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await syncNow();
              setRefreshing(false);
            }}
          />
        }
      />
      {selecting ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            padding: 12,
            backgroundColor: colors.card,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            flexDirection: 'row',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Button small title={t('Añadir a evento')} disabled={!selected.size} onPress={() => setAssignMode('event')} />
          {(store.settings.groups ?? []).length ? (
            <Button small kind="secondary" title={t('Compartir en grupo')} disabled={!selected.size} onPress={() => setAssignMode('group')} />
          ) : null}
          <Button
            small
            kind="danger"
            title={confirmDelete ? t('¿Borrar {n}?', { n: plural(selected.size, 'gasto', 'gastos') }) : t('Borrar')}
            disabled={!selected.size}
            onPress={deleteSelected}
          />
        </View>
      ) : (
        <>
          <Fab secondary icon="camera" a11y={t('Escanear recibo')} onPress={() => router.push('/expense/new?scan=camera')} />
          <Fab a11y={t('Nuevo gasto')} onPress={() => router.push('/expense/new')} />
        </>
      )}
      {notice && !selecting ? (
        <Pressable
          onPress={() => setNotice(null)}
          accessibilityRole="button"
          accessibilityLabel={notice}
          style={{
            position: 'absolute',
            left: 16,
            right: 96,
            bottom: 24,
            padding: 12,
            borderRadius: radius.md,
            backgroundColor: colors.text,
          }}
        >
          <Text style={{ color: colors.bg }}>{notice}</Text>
        </Pressable>
      ) : null}
      <AssignSheet
        mode={assignMode}
        expenses={selecting ? [...selected].map((id) => store.get('expenses', id)).filter((e): e is Expense => !!e) : []}
        onClose={() => setAssignMode(null)}
        onDone={(msg) => {
          setAssignMode(null);
          stopSelecting();
          setNotice(msg);
        }}
      />
    </View>
  );
}
