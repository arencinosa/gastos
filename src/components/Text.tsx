import { createContext, useContext, useRef, type ComponentRef } from 'react';
import {
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { useSheetAutoFocus } from './sheetFocus';
import { interFamily, weightOf, type FontWeight } from '../lib/theme';

/**
 * Text y TextInput con la fuente de la app (Inter). En Android e iOS cada peso
 * de una fuente propia es una familia distinta, así que el fontWeight de cada
 * estilo se traduce aquí a su familia. Un texto dentro de otro hereda el peso
 * y la cursiva del de fuera, como pasa con la fuente del sistema.
 */

interface Inherited {
  weight: FontWeight;
  italic: boolean;
}

const Parent = createContext<Inherited | null>(null);

function resolve(style: TextProps['style'], parent: Inherited | null): { font: TextStyle | null; own: Inherited } {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const weight = weightOf(flat.fontWeight) ?? parent?.weight ?? '400';
  const italic = flat.fontStyle ? flat.fontStyle === 'italic' : (parent?.italic ?? false);
  const own = { weight, italic };
  // una familia elegida a propósito (monoespaciada, por ejemplo) se respeta
  if (flat.fontFamily) return { font: null, own };
  return { font: { fontFamily: interFamily(weight, italic), fontWeight: 'normal', fontStyle: 'normal' }, own };
}

export function Text(props: TextProps) {
  const parent = useContext(Parent);
  const { font, own } = resolve(props.style, parent);
  const text = <RNText {...props} style={font ? [props.style, font] : props.style} />;
  if (parent && parent.weight === own.weight && parent.italic === own.italic) return text;
  return <Parent.Provider value={own}>{text}</Parent.Provider>;
}

export function TextInput(props: TextInputProps) {
  const { font } = resolve(props.style, null);
  const ref = useRef<ComponentRef<typeof RNTextInput>>(null);
  const autoFocus = useSheetAutoFocus(ref, props.autoFocus);
  return <RNTextInput {...props} ref={ref} autoFocus={autoFocus} style={font ? [props.style, font] : props.style} />;
}
