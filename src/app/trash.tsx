import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { showUndo } from '../components/Hint';
import { Button, Card, colors, Muted, Row, Screen } from '../components/ui';
import { formatShortDay, localDay } from '../lib/dates';
import { store, useScreenStoreVersion } from '../lib/db';
import { categoryName, t } from '../lib/i18n';
import { formatMoney, plural } from '../lib/money';
import { deletePhoto } from '../lib/photos';
import { daysLeft, emptyTrash, expireTrash, purgeExpense, restoreExpense, TRASH_DAYS, trashItems } from '../lib/trash';
import type { Expense } from '../lib/types';
import { fs } from '../lib/theme';
import { CategoryBadge } from '../components/Icon';

/** Papelera: gastos borrados en los últimos días, para recuperarlos o borrarlos para siempre. */
export default function TrashScreen() {
  useScreenStoreVersion();
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => {
    void expireTrash(store, deletePhoto);
  }, []);
  const items = trashItems(store);

  return (
    <Screen>
      <Muted style={{ marginBottom: 12 }}>
        {t('Los gastos borrados se guardan aquí {n} días, con su recibo, y después se borran para siempre.', { n: TRASH_DAYS })}
      </Muted>
      {items.length ? (
        <>
          <Card>
            {items.map((e, i) => (
              <TrashRow
                key={e.id}
                e={e}
                last={i === items.length - 1}
                confirming={confirm === e.id}
                onRestore={() => {
                  restoreExpense(store, e.id);
                  showUndo(t('Gasto recuperado'), () => store.remove('expenses', e.id));
                }}
                onPurge={() => {
                  if (confirm !== e.id) return setConfirm(e.id);
                  setConfirm(null);
                  void purgeExpense(store, e.id, deletePhoto);
                }}
              />
            ))}
          </Card>
          <Button
            kind="danger"
            title={confirm === 'all' ? t('¿Borrar {n} para siempre?', { n: plural(items.length, 'gasto', 'gastos') }) : t('Vaciar papelera')}
            onPress={() => {
              if (confirm !== 'all') return setConfirm('all');
              setConfirm(null);
              void emptyTrash(store, deletePhoto);
            }}
          />
        </>
      ) : (
        <Card>
          <Muted>{t('La papelera está vacía.')}</Muted>
        </Card>
      )}
    </Screen>
  );
}

function TrashRow({
  e,
  last,
  confirming,
  onRestore,
  onPurge,
}: {
  e: Expense;
  last: boolean;
  confirming: boolean;
  onRestore: () => void;
  onPurge: () => void;
}) {
  const cat = store.get('categories', e.category_id) ?? e.category_snapshot ?? undefined;
  const mer = store.get('merchants', e.merchant_id) ?? (e.merchant_name ? { name: e.merchant_name } : undefined);
  const group = store.group(e.group_id);
  const title = e.transfer_to
    ? t('Pago para saldar deudas')
    : e.name || mer?.name || (cat ? categoryName(cat) : null) || t('Gasto');
  const details = [
    formatShortDay(localDay(e.spent_at)),
    group ? t('Grupo «{name}»', { name: group.name }) : null,
    e.receipt_id ? t('Con recibo') : null,
    t('se borra en {n}', { n: plural(daysLeft(e), 'día', 'días') }),
  ].filter(Boolean);
  return (
    <View style={{ paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.border, gap: 8 }}>
      <Row>
        <CategoryBadge emoji={e.transfer_to ? '🤝' : cat?.icon} color={cat?.color} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: fs.md, color: colors.text, fontWeight: '600' }} numberOfLines={1}>
            {title}
          </Text>
          <Text style={{ fontSize: fs.xs, color: colors.muted }}>{details.join(' · ')}</Text>
        </View>
        <Text style={{ fontSize: fs.md, fontWeight: '700', color: colors.text }}>{formatMoney(e.amount, e.currency)}</Text>
      </Row>
      <Row style={{ justifyContent: 'flex-end' }}>
        <Button small kind="secondary" title={t('Recuperar')} onPress={onRestore} />
        <Button small kind="danger" title={confirming ? t('¿Borrar para siempre?') : t('Borrar para siempre')} onPress={onPurge} />
      </Row>
    </View>
  );
}
