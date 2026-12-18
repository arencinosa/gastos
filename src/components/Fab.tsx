import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Icon, type IconName } from './Icon';
import { colors } from './ui';
import { onColor } from '../lib/theme';

/**
 * Esconde los botones flotantes al bajar por una lista y los vuelve a mostrar al subir o al llegar arriba: si no,
 * tapan lo que hay en la esquina (los importes del análisis, por ejemplo).
 */
export function useHideOnScroll(): { hidden: boolean; onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void } {
  const [hidden, setHidden] = useState(false);
  const last = useRef(0);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    const dy = y - last.current;
    if (Math.abs(dy) < 8) return;
    last.current = y;
    const next = y > 40 && dy > 0;
    if (next !== hidden) setHidden(next);
  };
  return { hidden, onScroll };
}

export function Fab({
  onPress,
  icon = 'plus',
  a11y,
  secondary,
  hidden,
}: {
  onPress: () => void;
  icon?: IconName;
  a11y: string;
  /** Botón pequeño encima del principal (p. ej. escanear recibo). */
  secondary?: boolean;
  /** Fuera de la pantalla mientras se baja por la lista (ver useHideOnScroll). */
  hidden?: boolean;
}) {
  const [shift] = useState(() => new Animated.Value(hidden ? 1 : 0));
  useEffect(() => {
    Animated.timing(shift, { toValue: hidden ? 1 : 0, duration: 180, useNativeDriver: true }).start();
  }, [hidden, shift]);
  const bottom = secondary ? 92 : 24;
  return (
    <Animated.View
      pointerEvents={hidden ? 'none' : 'box-none'}
      style={{
        position: 'absolute',
        right: secondary ? 26 : 20,
        bottom,
        opacity: shift.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        transform: [{ translateY: shift.interpolate({ inputRange: [0, 1], outputRange: [0, bottom + 80] }) }],
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={a11y}
        accessibilityElementsHidden={hidden}
        importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
        onPress={onPress}
        style={({ pressed }) => ({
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
    </Animated.View>
  );
}
