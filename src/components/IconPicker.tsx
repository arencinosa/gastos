import { Pressable, View } from 'react-native';
import { CategoryBadge, ICON_EMOJIS, iconForEmoji } from './Icon';
import { colors } from './ui';
import { t } from '../lib/i18n';
import { radius, space } from '../lib/theme';

/**
 * El icono de una categoría como botón: muestra el dibujo y, al pulsarlo,
 * abre debajo la lista de iconos.
 */
export function IconButton({
  emoji,
  color,
  open,
  onPress,
  label,
}: {
  emoji: string | null | undefined;
  color: string | null | undefined;
  open: boolean;
  onPress: () => void;
  /** Lo que lee el lector de pantalla; por defecto «Ícono». */
  label?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label ?? t('Ícono')}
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

/**
 * La lista de iconos que se abre con IconButton. Si la categoría tiene un emoji
 * sin dibujo equivalente (de antes), sale primero para poder conservarlo.
 */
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
  const options = value && !current ? [value, ...ICON_EMOJIS] : ICON_EMOJIS;
  return (
    <View style={{ marginTop: space.md, flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {options.map((e) => {
        const selected = e === value || (current != null && iconForEmoji(e) === current);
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
  );
}
