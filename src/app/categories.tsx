import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Button, Card, colors, Muted, Row, Screen, styles } from '../components/ui';
import { newId, store, useStoreVersion } from '../lib/db';
import { CATEGORY_COLORS } from '../lib/defaults';
import type { Category } from '../lib/types';
import { categoryName, t } from '../lib/i18n';

export default function CategoriesScreen() {
  useStoreVersion();
  const cats = store.all('categories').sort((a, b) => a.sort_order - b.sort_order);
  const [newName, setNewName] = useState('');
  const [newIcon, setNewIcon] = useState('');

  const move = (c: Category, dir: -1 | 1) => {
    const i = cats.findIndex((x) => x.id === c.id);
    const other = cats[i + dir];
    if (!other) return;
    store.update('categories', c.id, { sort_order: other.sort_order });
    store.update('categories', other.id, { sort_order: c.sort_order === other.sort_order ? c.sort_order + dir : c.sort_order });
  };

  const add = () => {
    if (!newName.trim()) return;
    store.insert('categories', {
      id: newId(),
      name: newName.trim(),
      icon: newIcon.trim() || null,
      color: CATEGORY_COLORS[cats.length % CATEGORY_COLORS.length],
      sort_order: (cats[cats.length - 1]?.sort_order ?? -1) + 1,
      archived: false,
    });
    setNewName('');
    setNewIcon('');
  };

  return (
    <Screen>
      <Muted style={{ marginBottom: 12 }}>{t('Las categorías archivadas no aparecen al registrar gastos, pero se mantienen en los gastos antiguos y en los balances. Las de tipo «Ingreso» (salario, regalos…) no cuentan como gasto.')}</Muted>
      {cats.map((c, i) => (
        <CategoryRow key={c.id} c={c} first={i === 0} last={i === cats.length - 1} onMove={(d) => move(c, d)} />
      ))}
      <Card>
        <Row>
          <TextInput
            value={newIcon}
            onChangeText={setNewIcon}
            placeholder="🙂"
            style={[styles.input, { width: 56, textAlign: 'center' }]}
          />
          <TextInput
            value={newName}
            onChangeText={setNewName}
            placeholder={t('Nueva categoría')}
            placeholderTextColor={colors.muted}
            onSubmitEditing={add}
            style={[styles.input, { flex: 1 }]}
          />
        </Row>
        <View style={{ height: 8 }} />
        <Button title={t('Añadir')} onPress={add} disabled={!newName.trim()} />
      </Card>
    </Screen>
  );
}

function CategoryRow({ c, first, last, onMove }: { c: Category; first: boolean; last: boolean; onMove: (d: -1 | 1) => void }) {
  const [name, setName] = useState(categoryName(c));
  const [icon, setIcon] = useState(c.icon ?? '');
  const commit = () => {
    if (name.trim() && (name.trim() !== categoryName(c) || (icon.trim() || null) !== c.icon))
      store.update('categories', c.id, { name: name.trim(), icon: icon.trim() || null });
  };
  return (
    <Card style={{ opacity: c.archived ? 0.55 : 1 }}>
      <Row>
        <TextInput value={icon} onChangeText={setIcon} onBlur={commit} style={[styles.input, { width: 56, textAlign: 'center' }]} />
        <TextInput value={name} onChangeText={setName} onBlur={commit} onSubmitEditing={commit} style={[styles.input, { flex: 1 }]} />
      </Row>
      <Row style={{ marginTop: 8, flexWrap: 'wrap' }}>
        {CATEGORY_COLORS.map((col) => (
          <Pressable
            key={col}
            onPress={() => store.update('categories', c.id, { color: col })}
            style={{
              width: 22,
              height: 22,
              borderRadius: 11,
              backgroundColor: col,
              borderWidth: c.color === col ? 3 : 0,
              borderColor: colors.text,
            }}
          />
        ))}
      </Row>
      <Row style={{ marginTop: 8 }}>
        <Button small kind="secondary" title="↑" onPress={() => onMove(-1)} disabled={first} />
        <Button small kind="secondary" title="↓" onPress={() => onMove(1)} disabled={last} />
        <Button
          small
          kind="secondary"
          title={c.kind === 'income' ? t('Ingreso') : t('Gasto')}
          onPress={() => store.update('categories', c.id, { kind: c.kind === 'income' ? 'expense' : 'income' })}
        />
        <Button
          small
          kind="secondary"
          title={c.archived ? t('Restaurar') : t('Archivar')}
          onPress={() => store.update('categories', c.id, { archived: !c.archived })}
        />
        <Text style={{ flex: 1 }} />
      </Row>
    </Card>
  );
}
