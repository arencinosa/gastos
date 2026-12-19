import { useRef, useState } from 'react';
import { SelectField } from '../../components/SelectField';
import { View } from 'react-native';
import { Text } from '../../components/Text';
import { Button, Card, colors, Field, Muted, Row, Screen } from '../../components/ui';
import { newId, store, useScreenStoreVersion } from '../../lib/db';
import { categoryName, t } from '../../lib/i18n';
import { normalizeMerchant } from '../../lib/merchants';
import type { BankRule } from '../../lib/types';
import { AutosaveNote } from '../../components/AutosaveNote';
import { useAutosave, type SaveResult } from '../../lib/autosave';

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
                ? `→ ${categoryName(cat)}`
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

  // la regla se crea en cuanto es válida; desde ahí cada cambio la actualiza
  const createdId = useRef<string | null>(null);
  const [original] = useState(() => (rule ? { ...rule } : null));
  const [created, setCreated] = useState<string | null>(null);
  const save = (): SaveResult => {
    const id = createdId.current ?? rule?.id;
    if (!valid) return id ? false : null;
    const patch = { pattern: clean, action, category_id: action === 'ignore' ? null : categoryId, name: name.trim() || null, learned: false };
    if (id) {
      if (!store.get('bank_rules', id) || store.get('bank_rules', id)?.deleted_at) return null;
      store.update('bank_rules', id, patch);
    } else {
      createdId.current = store.insert('bank_rules', { id: newId(), hits: 0, ...patch }).id;
      setCreated(createdId.current);
    }
    return true;
  };
  const autosave = useAutosave(JSON.stringify([pattern, name, action, categoryId]), save);
  const ruleId = created ?? rule?.id;

  return (
    <Card>
      <Field label={t('Si la descripción contiene')} value={pattern} onChangeText={setPattern} placeholder={t('Ej.: tim hortons')} autoCapitalize="none" />
      <SelectField
        label={t('Acción')}
        value={action}
        options={[
          { value: 'categorize' as const, label: t('Poner categoría') },
          { value: 'ignore' as const, label: t('Ignorar') },
        ]}
        onChange={(v) => v && setAction(v)}
      />
      {action === 'categorize' ? (
        <>
          <SelectField
            label={t('Categoría')}
            value={categoryId}
            options={categories.map((c) => ({ value: c.id, label: categoryName(c), emoji: c.icon, color: c.color }))}
            onChange={(v) => v && setCategoryId(v)}
          />
          <Field label={t('Nombre del gasto (opcional)')} value={name} onChangeText={setName} placeholder={t('Se deriva de la descripción')} />
        </>
      ) : null}
      <AutosaveNote
        status={autosave.status}
        waiting={!ruleId ? t('La regla se guarda sola en cuanto tenga texto y categoría.') : null}
      />
      <Row>
        <Button
          title={t('Listo')}
          onPress={async () => {
            if ((await autosave.flush()) !== 'invalid') onDone();
          }}
        />
        {autosave.changed && ruleId ? (
          <Button
            kind="secondary"
            icon="undo"
            title={original ? t('Deshacer cambios') : t('Descartar regla')}
            onPress={() => {
              autosave.cancel();
              if (original) store.update('bank_rules', original.id, original);
              else if (createdId.current) store.remove('bank_rules', createdId.current);
              onDone();
            }}
          />
        ) : null}
        {/* una regla creada aquí ya se quita con «Descartar regla» */}
        {ruleId && original ? (
          <Button
            kind="danger"
            title={t('Borrar')}
            onPress={() => {
              autosave.cancel();
              store.remove('bank_rules', ruleId);
              onDone();
            }}
          />
        ) : null}
      </Row>
    </Card>
  );
}
