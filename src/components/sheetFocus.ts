import { createContext, useContext, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Keyboard, Platform, type TextInput } from 'react-native';

/** Dentro de una hoja, si ya terminó de abrirse; fuera de una hoja, null. */
export const SheetShown = createContext<boolean | null>(null);

/** Lo que tarda la ventana de la hoja en recibir el foco del sistema después de abrirse. */
const WINDOW_FOCUS_MS = 100;
/** Para entonces el teclado ya habría terminado de salir. */
const RETRY_MS = 700;

/**
 * `autoFocus` que también saca el teclado dentro de una hoja en Android.
 *
 * Allí el campo se enfoca al montarse, antes de que la ventana del Modal tenga el foco, y Android no hace caso a
 * la petición de mostrar el teclado: queda el cursor en el campo, pero sin teclado. Por eso se enfoca cuando la
 * hoja ya se abrió. Devuelve el `autoFocus` que hay que pasarle al campo.
 */
export function useSheetAutoFocus(ref: RefObject<ComponentRef<typeof TextInput> | null>, autoFocus: boolean | undefined): boolean | undefined {
  const shown = useContext(SheetShown);
  const [wait] = useState(() => Platform.OS === 'android' && !!autoFocus && shown === false);
  const done = useRef(false);
  useEffect(() => {
    if (!wait || !shown || done.current) return;
    const first = setTimeout(() => {
      done.current = true;
      ref.current?.focus();
    }, WINDOW_FOCUS_MS);
    const retry = setTimeout(() => {
      const input = ref.current;
      // si ya hay teclado, o la persona pasó a otro campo, no se toca nada
      if (!input?.isFocused() || Keyboard.isVisible()) return;
      // enfocar un campo que ya tiene el foco no hace nada: hay que quitárselo antes
      input.blur();
      input.focus();
    }, WINDOW_FOCUS_MS + RETRY_MS);
    return () => {
      clearTimeout(first);
      clearTimeout(retry);
    };
  }, [wait, shown, ref]);
  return wait ? false : autoFocus;
}
