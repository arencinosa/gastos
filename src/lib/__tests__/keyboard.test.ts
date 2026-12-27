import { describe, expect, it } from 'vitest';
import { areaAboveKeyboard, areaOfViewport, keyboardInsets } from '../keyboard';

describe('sitio que deja el teclado', () => {
  it('sin teclado no añade márgenes', () => {
    expect(keyboardInsets(800, areaAboveKeyboard(null))).toEqual({ paddingTop: 0, paddingBottom: 0 });
    expect(keyboardInsets(800, areaOfViewport({ offsetTop: 0, height: 800, scale: 1 }))).toEqual({ paddingTop: 0, paddingBottom: 0 });
  });

  it('en Android e iOS sube el contenido hasta el borde del teclado', () => {
    expect(keyboardInsets(800, areaAboveKeyboard({ screenY: 500 }))).toEqual({ paddingTop: 0, paddingBottom: 300 });
  });

  it('si la ventana ya se achicó, no deja un hueco de más', () => {
    expect(keyboardInsets(500, areaAboveKeyboard({ screenY: 500 }))).toEqual({ paddingTop: 0, paddingBottom: 0 });
  });

  it('no hace caso de un teclado en la posición 0 (transiciones de fundido en iOS)', () => {
    expect(areaAboveKeyboard({ screenY: 0 })).toBeNull();
  });

  it('en la web sigue a lo visible, también si Safari desplaza la página', () => {
    expect(keyboardInsets(800, areaOfViewport({ offsetTop: 0, height: 500, scale: 1 }))).toEqual({ paddingTop: 0, paddingBottom: 300 });
    expect(keyboardInsets(800, areaOfViewport({ offsetTop: 120, height: 500, scale: 1 }))).toEqual({ paddingTop: 120, paddingBottom: 180 });
  });

  it('no confunde ampliar la página con abrir el teclado', () => {
    expect(areaOfViewport({ offsetTop: 100, height: 400, scale: 2 })).toBeNull();
  });
});
