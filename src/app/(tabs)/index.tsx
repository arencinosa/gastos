import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, SectionList, Text, TextInput, View } from 'react-native';
import { Analysis } from '../../components/Analysis';
import { AssignSheet } from '../../components/AssignSheet';
import { BudgetBanner } from '../../components/Budget';
import { ExpenseRow } from '../../components/ExpenseRow';
import { Fab } from '../../components/Fab';
import { SyncBadge } from '../../components/SyncBadge';
import { Button, Chip, colors, styles } from '../../components/ui';
import { scopeValue, type Scope } from '../../lib/balances';
import { formatDay, localDay, localMonth } from '../../lib/dates';
import { buildSections, LIST_SORTS, type ListSort } from '../../lib/listSort';
import { setSyncedPrefs } from '../../lib/prefs';
import { store, useStoreVersion } from '../../lib/db';
import { useSession } from '../../lib/session';
import { formatMoney, round2 } from '../../lib/money';
import { myShareIn } from '../../lib/splits';
import { expandSpread } from '../../lib/spread';
import type { Expense } from '../../lib/types';
import { categoryName, t } from '../../lib/i18n';

export default function ExpensesScreen() {
  const v = useStoreVersion();
  const [q, setQ] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const { syncNow } = useSession();
  // selección de varios gastos para pasarlos a un evento o a un grupo
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [assignMode, setAssignMode] = useState<'event' | 'group' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const selecting = selected != null;
  const toggle = (ids: string[], on?: boolean) => {
    const next = new Set(selected ?? []);
    const add = on ?? !ids.every((id) => next.has(id));
    for (const id of ids) if (add) next.add(id);
    else next.delete(id);
    setSelected(next);
  };
  // el resultado de la última acción se muestra unos segundos
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  const startSelecting = (id?: string) => {
    setNotice(null);
    setSelected(new Set(id ? [id] : []));
  };
  const base = store.settings.baseCurrency;
  const sort: ListSort = store.settings.listSort ?? 'date';
  const analysisHidden = !!store.settings.analysisHidden;
  // análisis del mes en curso: tus gastos personales y tu parte de los compartidos
  const now = localDay(new Date());
  const monthRange = { from: now.slice(0, 8) + '01', to: now };
  const scope: Scope = { kind: 'me', userId: store.settings.userId };

  const { sections, monthTotal, todayTotal } = useMemo(() => {
    const term = q.trim().toLowerCase();
    const all = store
      .all('expenses')
      .filter((e) => !e.transfer_to)
      .sort((a, b) => b.spent_at.localeCompare(a.spent_at));
    const matches = (e: Expense) => {
      if (!term) return true;
      const hay = [
        e.name,
        store.get('merchants', e.merchant_id)?.name,
        store.get('categories', e.category_id)?.name,
        store.get('events', e.event_id)?.name,
        store.group(e.group_id)?.name,
        e.note,
        e.city,
        e.country,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(term);
    };
    const today = localDay(new Date());
    const month = localMonth(new Date());
    let monthTotal = 0;
    let todayTotal = 0;
    const isIncome = (e: Expense) => store.get('categories', e.category_id)?.kind === 'income';
    // tus gastos personales y tu parte de los compartidos; los repartidos cuentan una parte en cada día
    const me = store.settings.userId;
    const mine = (e: Expense) => (isIncome(e) ? 0 : (myShareIn(e, me, base) ?? 0));
    for (const e of expandSpread(all)) {
      if (localMonth(e.spent_at) === month) monthTotal += mine(e);
      if (localDay(e.spent_at) === today) todayTotal += mine(e);
    }
    return {
      monthTotal: round2(monthTotal),
      todayTotal: round2(todayTotal),
      sections: buildSections(all.filter(matches), sort, {
        group: (id) => store.group(id),
        event: (id) => store.get('events', id),
        category: (e) => {
          const c = store.get('categories', e.category_id) ?? e.category_snapshot ?? undefined;
          return c ? { name: categoryName(c), icon: c.icon } : undefined;
        },
        mine,
        labels: { personal: t('Personales'), noEvent: t('Sin evento'), noCategory: t('Sin categoría'), byAmount: t('Mayor importe primero') },
      }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, q, sort]);
  const visibleIds = sections.flatMap((s) => s.data.map((e) => e.id));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SectionList
        sections={sections}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 100, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View>
            <View style={[styles.card, { flexDirection: 'row', justifyContent: 'space-between' }]}>
              <View>
                <Text style={styles.muted}>{t('Hoy')}</Text>
                <Text style={{ fontSize: 20, fontWeight: '700', color: colors.text }}>{formatMoney(todayTotal, base)}</Text>
              </View>
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                <SyncBadge />
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.muted}>{t('Este mes')}</Text>
                <Text style={{ fontSize: 20, fontWeight: '700', color: colors.text }}>{formatMoney(monthTotal, base)}</Text>
              </View>
            </View>
            <BudgetBanner />
            <View style={styles.card}>
              <Analysis
                expenses={store.all('expenses')}
                lookups={{ categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') }}
                currency={base}
                filter={{ ...monthRange, scope }}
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
                    <Text style={{ color: colors.primary }}>
                      {t('Este mes')} {analysisHidden ? '▸' : '▾'}
                    </Text>
                  </Pressable>
                }
                onOpen={(dim, key, label) =>
                  router.push({ pathname: '/breakdown', params: { dim, key, label, ...monthRange, scope: 'me' } })
                }
              />
            </View>
            <TextInput
              placeholder={t('Buscar nombre, comercio, categoría, evento, ciudad…')}
              placeholderTextColor={colors.muted}
              value={q}
              onChangeText={setQ}
              style={[styles.input, { marginBottom: 8 }]}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
              <Text style={styles.muted}>{t('Ordenar por')}</Text>
              {LIST_SORTS.map((o) => (
                <Chip key={o.key} label={t(o.label)} selected={sort === o.key} onPress={() => setSyncedPrefs(store, { listSort: o.key })} />
              ))}
            </ScrollView>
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
                  <Pressable onPress={() => setSelected(null)} hitSlop={8} accessibilityRole="button">
                    <Text style={{ color: colors.primary }}>{t('Cancelar')}</Text>
                  </Pressable>
                </>
              ) : (
                <>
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
          const ids = section.data.map((e) => e.id);
          const all = selecting && ids.every((id) => selected.has(id));
          return (
            <Pressable
              disabled={!selecting}
              onPress={() => toggle(ids)}
              accessibilityRole={selecting ? 'checkbox' : undefined}
              accessibilityState={selecting ? { checked: all } : undefined}
              style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 14, paddingBottom: 2 }}
            >
              <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>
                {selecting ? (all ? '☑ ' : '☐ ') : ''}
                {section.day ? formatDay(section.day) : `${section.icon ? section.icon + ' ' : ''}${section.title}`}
              </Text>
              <Text style={{ color: colors.muted }}>{formatMoney(section.total, base)}</Text>
            </Pressable>
          );
        }}
        renderItem={({ item }) => (
          <ExpenseRow
            e={item}
            showDate={sort !== 'date'}
            hide={sort === 'event' ? ['event'] : sort === 'group' ? ['group'] : []}
            selected={selecting ? selected.has(item.id) : undefined}
            onPress={selecting ? () => toggle([item.id]) : undefined}
            onLongPress={selecting ? undefined : () => startSelecting(item.id)}
          />
        )}
        ListEmptyComponent={
          <Text style={[styles.muted, { textAlign: 'center', marginTop: 40 }]}>
            {q ? t('Nada coincide con la búsqueda.') : t('Aún no hay gastos. Pulsa + para registrar el primero.')}
          </Text>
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
        </View>
      ) : (
        <>
          <Fab secondary label="📷" a11y={t('Escanear recibo')} onPress={() => router.push('/expense/new?scan=camera')} />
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
            borderRadius: 12,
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
          setSelected(null);
          setNotice(msg);
        }}
      />
    </View>
  );
}
