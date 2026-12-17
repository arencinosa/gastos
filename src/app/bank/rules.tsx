import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../components/Text';
import { Button, Card, Chip, ChipRow, colors, Field, Label, Muted, Row, Screen } from '../../components/ui';
import { newId, store, useScreenStoreVersion } from '../../lib/db';
import { categoryName, t } from '../../lib/i18n';
import { normalizeMerchant } from '../../lib/merchants';
import type { BankRule } from '../../lib/types';

export default function BankRulesScreen() {
  useScreenStoreVersion();
  const rules = store.all('bank_rules').sort((a, b) => b.hits - a.hits || a.pattern.localeCompare(b.pattern));
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <Screen>
      <Muted style={{ marginBottom: 12 }}>
        {t('Si la descripción del banco contiene las palabras de una regla, el movimiento recibe su categoría (o se ignora). Si varias coinciden, gana la más larga. Se aplican al importar extractos.')}
      </Muted>
      {editing === 'new' ? <RuleForm onDone={() => setEditing(null)} /> : <Button title={t('Nueva regla')} onPress={() => setEditing('new')} />}
      <View style={{ height: 12 }} />
      {!rules.length ? <Muted>{t('Aún no hay reglas: se irán creando al corregir las importaciones.')}</Muted> : null}
      {rules.map((r) =>
        editing === r.id ? (
          <RuleForm key={r.id} rule={r} onDone={() => setEditing(null)} />
        ) : (
          <RuleRow key={r.id} r={r} onEdit={() => setEditing(r.id)} />
        ),
      )}
    </Screen>
  );
}

function RuleRow({ r, onEdit }: { r: BankRule; onEdit: () => void }) {
  const cat = store.get('categories', r.category_id);
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '600' }}>«{r.pattern}»</Text>
          <Muted>
            {r.action === 'ignore'
              ? t('Se ignora')
              : cat
                ? `→ ${cat.icon ?? ''} ${categoryName(cat)}`
                : t('Sin categoría')}
            {r.name ? ` · ${r.name}` : ''}
          </Muted>
          <Muted>
            {r.learned ? t('Aprendida de tus correcciones') : t('Creada a mano')}
            {r.hits ? ` · ${t('usada {n} veces', { n: r.hits })}` : ''}
          </Muted>
        </View>
        <Button small kind="secondary" title={t('Editar')} onPress={onEdit} />
      </Row>
    </Card>
  );
}

function RuleForm({ rule, onDone }: { rule?: BankRule; onDone: () => void }) {
  const [pattern, setPattern] = useState(rule?.pattern ?? '');
  const [name, setName] = useState(rule?.name ?? '');
  const [action, setAction] = useState<BankRule['action']>(rule?.action ?? 'categorize');
  const [categoryId, setCategoryId] = useState<string | null>(rule?.category_id ?? null);
  const categories = store.all('categories').filter((c) => !c.archived).sort((a, b) => a.sort_order - b.sort_order);
  const clean = normalizeMerchant(pattern);
  const valid = !!clean && (action === 'ignore' || !!categoryId);

  const save = () => {
    const patch = { pattern: clean, action, category_id: action === 'ignore' ? null : categoryId, name: name.trim() || null, learned: false };
    if (rule) store.update('bank_rules', rule.id, patch);
    else store.insert('bank_rules', { id: newId(), hits: 0, ...patch });
    onDone();
  };

  return (
    <Card>
      <Field label={t('Si la descripción contiene')} value={pattern} onChangeText={setPattern} placeholder={t('Ej.: tim hortons')} autoCapitalize="none" />
      <ChipRow>
        <Chip label={t('Poner categoría')} selected={action === 'categorize'} onPress={() => setAction('categorize')} />
        <Chip label={t('Ignorar')} selected={action === 'ignore'} onPress={() => setAction('ignore')} />
      </ChipRow>
      {action === 'categorize' ? (
        <>
          <Label>{t('Categoría')}</Label>
          <ChipRow>
            {categories.map((c) => (
              <Chip
                key={c.id}
                label={`${c.icon ?? ''} ${categoryName(c)}`.trim()}
                selected={c.id === categoryId}
                color={c.color}
                onPress={() => setCategoryId(c.id)}
              />
            ))}
          </ChipRow>
          <Field label={t('Nombre del gasto (opcional)')} value={name} onChangeText={setName} placeholder={t('Se deriva de la descripción')} />
        </>
      ) : null}
      <Row>
        <Button title={t('Guardar')} onPress={save} disabled={!valid} />
        <Button kind="secondary" title={t('Cancelar')} onPress={onDone} />
        {rule ? (
          <Button
            kind="danger"
            title={t('Borrar')}
            onPress={() => {
              store.remove('bank_rules', rule.id);
              onDone();
            }}
          />
        ) : null}
      </Row>
    </Card>
  );
}
