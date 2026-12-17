import { useState } from 'react';
import { View } from 'react-native';
import { TextInput } from './Text';
import { IconButton, IconChoices } from './IconPicker';
import { Button, Chip, ChipRow, colors, Row, styles } from './ui';
import { addCategory, nextCategoryColor } from '../lib/categories';
import { newId, store } from '../lib/db';
import { t } from '../lib/i18n';
import type { Category, CategoryKind } from '../lib/types';

/**
 * Formulario para crear una categoría: icono, nombre y si es de gasto o de
 * ingreso. Se usa en Ajustes → Categorías y dentro del formulario de un gasto.
 */
export function NewCategoryForm({
  initialKind = 'expense',
  autoFocus,
  onCreated,
  onCancel,
}: {
  initialKind?: CategoryKind;
  autoFocus?: boolean;
  onCreated?: (c: Category) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string | null>(null);
  const [kind, setKind] = useState<CategoryKind>(initialKind);
  const [picking, setPicking] = useState(false);
  const color = nextCategoryColor(store.all('categories').length);

  const add = () => {
    const c = addCategory(store, newId, { name, icon, kind });
    if (!c) return;
    setName('');
    setIcon(null);
    setPicking(false);
    onCreated?.(c);
  };

  return (
    <View>
      <Row>
        <IconButton emoji={icon} color={color} open={picking} onPress={() => setPicking((o) => !o)} />
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={t('Nueva categoría')}
          placeholderTextColor={colors.muted}
          accessibilityLabel={t('Nueva categoría')}
          autoFocus={autoFocus}
          onSubmitEditing={add}
          style={[styles.input, { flex: 1 }]}
        />
      </Row>
      {picking ? (
        <IconChoices
          value={icon}
          color={color}
          onPick={(e) => {
            setIcon(e);
            setPicking(false);
          }}
        />
      ) : null}
      <View style={{ height: 8 }} />
      <ChipRow>
        <Chip label={t('Gasto')} selected={kind === 'expense'} onPress={() => setKind('expense')} />
        <Chip label={t('Ingreso')} selected={kind === 'income'} onPress={() => setKind('income')} />
      </ChipRow>
      <Row>
        {onCancel ? (
          <View style={{ flex: 1 }}>
            <Button kind="secondary" title={t('Cancelar')} onPress={onCancel} />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Button title={t('Añadir')} onPress={add} disabled={!name.trim()} />
        </View>
      </Row>
    </View>
  );
}
