import { Pressable, StyleSheet } from 'react-native';
import { Icon, type IconName } from './Icon';
import { colors } from './ui';
import { onColor } from '../lib/theme';

export function Fab({
  onPress,
  icon = 'plus',
  a11y,
  secondary,
}: {
  onPress: () => void;
  icon?: IconName;
  a11y: string;
  /** Botón pequeño encima del principal (p. ej. escanear recibo). */
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={({ pressed }) => ({
        position: 'absolute',
        right: secondary ? 26 : 20,
        bottom: secondary ? 92 : 24,
        width: secondary ? 44 : 56,
        height: secondary ? 44 : 56,
        // cuadrado redondeado, como los iconos de categoría
        borderRadius: secondary ? 14 : 18,
        backgroundColor: secondary ? colors.card : colors.primary,
        borderWidth: secondary ? StyleSheet.hairlineWidth : 0,
        borderColor: colors.border,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.85 : 1,
        transform: [{ scale: pressed ? 0.96 : 1 }],
        shadowColor: secondary ? '#000' : colors.primary,
        shadowOpacity: secondary ? 0.12 : 0.3,
        shadowRadius: secondary ? 4 : 10,
        shadowOffset: { width: 0, height: secondary ? 2 : 5 },
        elevation: secondary ? 3 : 6,
      })}
    >
      <Icon name={icon} size={secondary ? 20 : 26} color={secondary ? colors.text : onColor(colors.primary)} strokeWidth={secondary ? 1.8 : 2.2} />
    </Pressable>
  );
}
