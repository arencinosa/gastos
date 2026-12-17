import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { TextInput } from './Text';
import { CategoryBadge, ICON_EMOJIS, iconForEmoji } from './Icon';
import { colors, Muted, styles } from './ui';
import { t } from '../lib/i18n';
import { radius, space } from '../lib/theme';

/**
 * El icono de una categoría como botón: muestra el dibujo y, al pulsarlo,
 * abre debajo la lista de iconos (y un campo para escribir otro emoji).
 */
export function IconButton({
  emoji,
  color,
  open,
  onPress,
}: {
  emoji: string | null;
  color: string | null | undefined;
  open: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('Ícono')}
      accessibilityState={{ expanded: open }}
      hitSlop={4}
      style={({ pressed }) => ({
        borderRadius: radius.md + 2,
        borderWidth: 2,
        borderColor: open ? colors.primary : 'transparent',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <CategoryBadge emoji={emoji} color={color} size={44} />
    </Pressable>
  );
}

/** La lista de iconos que se abre con IconButton. */
export function IconChoices({
  value,
  color,
  onPick,
}: {
  value: string | null;
  color: string | null | undefined;
  onPick: (emoji: string | null) => void;
}) {
  const current = value ? iconForEmoji(value) : null;
  const custom = value && !current ? value : '';
  const [other, setOther] = useState(custom);
  return (
    <View style={{ marginTop: space.md }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {ICON_EMOJIS.map((e) => {
          const selected = current != null && iconForEmoji(e) === current;
          return (
            <Pressable
              key={e}
              onPress={() => onPick(e)}
              hitSlop={2}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={e}
              style={{ borderRadius: radius.md, borderWidth: 2, borderColor: selected ? colors.primary : 'transparent' }}
            >
              <CategoryBadge emoji={e} color={selected ? color : colors.muted} size={40} />
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md }}>
        <Muted style={{ flex: 1 }}>{t('Otro emoji')}</Muted>
        <TextInput
          value={other}
          onChangeText={(v) => setOther([...v].slice(-2).join(''))}
          onBlur={() => other.trim() && onPick(other.trim())}
          onSubmitEditing={() => other.trim() && onPick(other.trim())}
          placeholder="🙂"
          accessibilityLabel={t('Otro emoji')}
          style={[styles.input, { width: 64, textAlign: 'center' }]}
        />
      </View>
    </View>
  );
}
