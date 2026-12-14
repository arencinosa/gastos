import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { colors } from '../lib/theme';

/**
 * Explicación breve de un ícono: tocarlo muestra el texto abajo durante unos
 * segundos, sin mover nada de la pantalla.
 */
let listener: ((text: string) => void) | null = null;

export function showHint(text: string): void {
  listener?.(text);
}

export function HintHost() {
  const [hint, setHint] = useState<{ text: string; at: number } | null>(null);
  useEffect(() => {
    listener = (text) => setHint({ text, at: Date.now() });
    return () => {
      listener = null;
    };
  }, []);
  useEffect(() => {
    if (!hint) return;
    const id = setTimeout(() => setHint(null), 2500);
    return () => clearTimeout(id);
  }, [hint]);
  if (!hint) return null;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: 16, right: 16, bottom: 96, alignItems: 'center' }}
    >
      <Text
        accessibilityLiveRegion="polite"
        style={{
          backgroundColor: colors.toast,
          borderWidth: 1,
          borderColor: colors.toastBorder,
          color: '#fff',
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: 10,
          fontSize: 14,
          overflow: 'hidden',
          maxWidth: 480,
          textAlign: 'center',
        }}
      >
        {hint.text}
      </Text>
    </View>
  );
}

/** Fragmento de texto con ícono que explica su significado al tocarlo. */
export function HintText({ children, hint }: { children: string; hint: string }) {
  return (
    <Text onPress={() => showHint(hint)} accessibilityLabel={hint} accessibilityRole="button">
      {children}
    </Text>
  );
}
