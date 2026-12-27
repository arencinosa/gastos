/** Parte de la ventana que queda a la vista con el teclado abierto, en puntos desde arriba. */
export interface VisibleArea {
  top: number;
  bottom: number;
}

/** Lo que dice el teclado en Android e iOS. */
export function areaAboveKeyboard(coords: { screenY: number } | null | undefined): VisibleArea | null {
  // en iOS, con «Preferir transiciones de fundido», el teclado puede decir que está en 0: esa posición no sirve
  if (!coords || coords.screenY <= 0) return null;
  return { top: 0, bottom: coords.screenY };
}

/** Lo que dice el navegador (`window.visualViewport`): el teclado del móvil lo achica, pero no la página. */
export function areaOfViewport(vv: { offsetTop: number; height: number; scale: number } | null | undefined): VisibleArea | null {
  // con la página ampliada con los dedos, lo visible es solo un trozo: no es el teclado
  if (!vv || vv.scale > 1.01) return null;
  return { top: vv.offsetTop, bottom: vv.offsetTop + vv.height };
}

/** Márgenes que dejan el contenido de una vista de alto `height` (que ocupa la ventana) dentro de lo visible. */
export function keyboardInsets(height: number, area: VisibleArea | null): { paddingTop: number; paddingBottom: number } {
  if (!area || height <= 0) return { paddingTop: 0, paddingBottom: 0 };
  return { paddingTop: Math.max(0, area.top), paddingBottom: Math.max(0, height - area.bottom) };
}
