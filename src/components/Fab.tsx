import { Pressable, Text } from 'react-native';
import { colors } from './ui';

export function Fab({ onPress, label = '+', a11y }: { onPress: () => void; label?: string; a11y: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={({ pressed }) => ({
        position: 'absolute',
        right: 20,
        bottom: 24,
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: colors.primary,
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
      <Text style={{ color: '#fff', fontSize: 32, lineHeight: 34 }}>{label}</Text>
    </Pressable>
  );
}
