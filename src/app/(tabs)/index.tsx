import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { RefreshControl, SectionList, Text, TextInput, View } from 'react-native';
import { BudgetBanner } from '../../components/Budget';
import { ExpenseRow } from '../../components/ExpenseRow';
import { Fab } from '../../components/Fab';
import { SyncBadge } from '../../components/SyncBadge';
import { colors, styles } from '../../components/ui';
import { formatDay, localDay, localMonth } from '../../lib/dates';
import { store, useStoreVersion } from '../../lib/db';
import { useSession } from '../../lib/session';
import { formatMoney, round2 } from '../../lib/money';
import { myShareIn } from '../../lib/splits';
import { expandSpread } from '../../lib/spread';
import type { Expense } from '../../lib/types';
import { t } from '../../lib/i18n';

export default function ExpensesScreen() {
  const v = useStoreVersion();
  const [q, setQ] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const { syncNow } = useSession();
  const base = store.settings.baseCurrency;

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
        e.note,
        e.city,
        e.country,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(term);
    };
    const byDay = new Map<string, Expense[]>();
    for (const e of all.filter(matches)) {
      const d = localDay(e.spent_at);
      byDay.set(d, [...(byDay.get(d) ?? []), e]);
    }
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
      sections: [...byDay.entries()].map(([day, data]) => ({
        day,
        total: round2(data.reduce((s, e) => s + mine(e), 0)),
        data,
      })),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, q]);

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
            <TextInput
              placeholder={t('Buscar nombre, comercio, categoría, evento, ciudad…')}
              placeholderTextColor={colors.muted}
              value={q}
              onChangeText={setQ}
              style={[styles.input, { marginBottom: 8 }]}
            />
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 14, paddingBottom: 2 }}>
            <Text style={{ fontWeight: '700', color: colors.text }}>{formatDay(section.day)}</Text>
            <Text style={{ color: colors.muted }}>{formatMoney(section.total, base)}</Text>
          </View>
        )}
        renderItem={({ item }) => <ExpenseRow e={item} />}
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
      <Fab secondary label="📷" a11y={t('Escanear recibo')} onPress={() => router.push('/expense/new?scan=camera')} />
      <Fab a11y={t('Nuevo gasto')} onPress={() => router.push('/expense/new')} />
    </View>
  );
}
