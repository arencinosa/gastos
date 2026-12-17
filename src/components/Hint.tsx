import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './Text';
import { t } from '../lib/i18n';
import { colors, fs, radius } from '../lib/theme';

/**
 * Explicación breve de un ícono: tocarlo muestra el texto abajo durante unos
 * segundos, sin mover nada de la pantalla.
 */
interface HintState {
  text: string;
  at: number;
  /** Botón «Deshacer» junto al texto. */
  undo?: () => void;
}

let listener: ((h: Omit<HintState, 'at'>) => void) | null = null;

export function showHint(text: string): void {
  listener?.({ text });
}

/** Mensaje con botón «Deshacer», p. ej. tras borrar un gasto. Dura más que una explicación. */
export function showUndo(text: string, undo: () => void): void {
  listener?.({ text, undo });
}

export function HintHost() {
  const [hint, setHint] = useState<HintState | null>(null);
  useEffect(() => {
    listener = (h) => setHint({ ...h, at: Date.now() });
    return () => {
      listener = null;
    };
  }, []);
  useEffect(() => {
    if (!hint) return;
    const id = setTimeout(() => setHint(null), hint.undo ? 6000 : 2500);
    return () => clearTimeout(id);
  }, [hint]);
  if (!hint) return null;
  const undo = hint.undo;
  return (
    <View
      pointerEvents={undo ? 'box-none' : 'none'}
      // con «Deshacer» se deja libre la esquina del botón + para que no lo tape
      style={{ position: 'absolute', left: 16, right: undo ? 96 : 16, bottom: 96, alignItems: 'center' }}
    >
      <View
        accessibilityLiveRegion="polite"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          backgroundColor: colors.toast,
          borderWidth: 1,
          borderColor: colors.toastBorder,
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: radius.md,
          maxWidth: 480,
        }}
      >
        <Text style={{ color: '#fff', fontSize: fs.md, textAlign: 'center', flexShrink: 1 }}>{hint.text}</Text>
        {undo ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              undo();
              setHint(null);
            }}
          >
            <Text style={{ color: '#8AB4FF', fontSize: fs.md, fontWeight: '700' }}>{t('Deshacer')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Fragmento de texto con ícono que explica su significado al tocarlo. */
export function HintText({ children, hint }: { children: ReactNode; hint: string }) {
  return (
    <Text onPress={() => showHint(hint)} accessibilityLabel={hint} accessibilityRole="button">
      {children}
    </Text>
  );
}
