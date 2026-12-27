import { useEffect, useState } from 'react';
import { Keyboard, Platform, View, type KeyboardEvent, type ViewProps } from 'react-native';
import { areaAboveKeyboard, areaOfViewport, keyboardInsets, type VisibleArea } from '../lib/keyboard';

function currentArea(): VisibleArea | null {
  if (Platform.OS === 'web') return typeof window === 'undefined' ? null : areaOfViewport(window.visualViewport);
  return areaAboveKeyboard(Keyboard.metrics());
}

/** Parte de la ventana que deja libre el teclado, o null si está cerrado (o no se sabe). */
function useVisibleArea(): VisibleArea | null {
  const [area, setArea] = useState(currentArea);
  useEffect(() => {
    if (Platform.OS === 'web') {
      const vv = window.visualViewport;
      if (!vv) return;
      const update = () => setArea(currentArea());
      vv.addEventListener('resize', update);
      vv.addEventListener('scroll', update);
      return () => {
        vv.removeEventListener('resize', update);
        vv.removeEventListener('scroll', update);
      };
    }
    const ios = Platform.OS === 'ios';
    const update = (e: KeyboardEvent, next: VisibleArea | null) => {
      if (ios) Keyboard.scheduleLayoutAnimation(e);
      setArea(next);
    };
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => update(e, areaAboveKeyboard(e.endCoordinates)));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', (e) => update(e, null));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return area;
}

/**
 * Fondo de un Modal que deja su contenido por encima del teclado.
 *
 * Hace falta porque el teclado no achica la ventana de un Modal: en Android la app se dibuja de borde a borde, en
 * iOS nunca lo hace y en la web del móvil solo cambia `visualViewport`. Si alguna vez la achica, el margen es 0.
 * Debe ocupar la ventana entera y no llevar margen interior propio arriba ni abajo.
 */
export function KeyboardArea({ style, ...props }: ViewProps) {
  const [height, setHeight] = useState(0);
  const area = useVisibleArea();
  return <View {...props} style={[{ flex: 1 }, style, keyboardInsets(height, area)]} onLayout={(e) => setHeight(e.nativeEvent.layout.height)} />;
}
