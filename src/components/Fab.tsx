import { Pressable } from 'react-native';
import { Text } from './Text';
import { colors } from './ui';
import { fs } from '../lib/theme';

export function Fab({
  onPress,
  label = '+',
  a11y,
  secondary,
}: {
  onPress: () => void;
  label?: string;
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
        bottom: secondary ? 96 : 24,
        width: secondary ? 48 : 60,
        height: secondary ? 48 : 60,
        borderRadius: secondary ? 24 : 30,
        backgroundColor: secondary ? colors.card : colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.85 : 1,
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 3 },
        elevation: 5,
      })}
    >
      <Text style={secondary ? { fontSize: fs.xxl } : { color: '#fff', fontSize: fs.display, lineHeight: 34 }}>{label}</Text>
    </Pressable>
  );
}
