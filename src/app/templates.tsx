import { router } from 'expo-router';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { Button, Card, colors, Muted, Row, Screen } from '../components/ui';
import { store, useScreenStoreVersion } from '../lib/db';
import { categoryName, t } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { sortTemplates } from '../lib/templates';
import type { ExpenseTemplate } from '../lib/types';

/** Plantillas de gastos que se repiten: usarlas para crear un gasto, o borrarlas. */
export default function TemplatesScreen() {
  useScreenStoreVersion();
  const templates = sortTemplates(store.all('expense_templates'));

  return (
    <Screen>
      <Muted style={{ marginBottom: 12 }}>
        {t('Para crear una plantilla, rellena un gasto y pulsa «Guardar como plantilla». Para cambiarla, guarda otra con el mismo nombre. Al añadir un gasto, tócala arriba del formulario y solo tendrás que revisarlo: se guarda solo.')}
      </Muted>
      {!templates.length ? <Muted>{t('Aún no tienes plantillas.')}</Muted> : null}
      {templates.map((tpl) => (
        <TemplateRow key={tpl.id} tpl={tpl} />
      ))}
    </Screen>
  );
}

function TemplateRow({ tpl }: { tpl: ExpenseTemplate }) {
  const cat = store.get('categories', tpl.category_id);
  const group = tpl.share_group_id ? store.group(tpl.share_group_id) : undefined;
  const details = [
    tpl.amount != null ? formatMoney(tpl.amount, tpl.currency ?? store.settings.baseCurrency) : t('Importe a escribir cada vez'),
    cat ? categoryName(cat) : null,
    tpl.merchant_name,
    group ? t('Grupo «{name}»', { name: group.name }) : null,
  ].filter(Boolean);
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '600' }}>{tpl.name}</Text>
          <Muted>{details.join(' · ')}</Muted>
          {tpl.uses ? <Muted>{tpl.uses === 1 ? t('1 uso') : t('{n} usos', { n: tpl.uses })}</Muted> : null}
        </View>
        <Button small title={t('Usar')} onPress={() => router.push(`/expense/new?template=${tpl.id}`)} />
        <Button small kind="danger" title={t('Borrar')} onPress={() => store.remove('expense_templates', tpl.id)} />
      </Row>
    </Card>
  );
}
