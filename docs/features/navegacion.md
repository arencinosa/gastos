# Navegación

[← Volver al README](../../README.md)

- El **menú principal** (Gastos, Eventos, Grupos, Balances y Ajustes) está siempre a mano, también dentro de un
  evento, un grupo, un gasto o las páginas de Ajustes. Desde una pantalla anidada, tocar una sección vuelve a esa
  pestaña.
- En **pantallas anchas** (desde 768 px, p. ej. la web en el ordenador o una tableta) el menú es una **barra lateral**.
  Con el botón de arriba (dos flechas a la izquierda y «Solo íconos», o a la derecha con la barra plegada) se alterna entre ver los nombres o solo los íconos; con solo íconos, el
  nombre aparece al pasar el ratón.
- En el **móvil** el menú va abajo; la pestaña activa lleva una píldora de color detrás del ícono. La flecha pequeña del final (hacia abajo o hacia arriba) alterna igualmente entre nombres e íconos.
  En Android y iOS la barra se esconde mientras el teclado está abierto.
- Las **hojas que suben desde abajo** (crear un grupo, elegir una moneda, poner un límite…) se colocan por encima del
  teclado; si no caben enteras, su contenido se desplaza. Si la hoja empieza por un campo de texto, se abre ya con
  el cursor en él y el teclado visible.
- La preferencia (nombres o solo íconos) se guarda en cada dispositivo, porque depende del tamaño de la pantalla.
- La **flecha de volver** aparece siempre en las pantallas anidadas. Si no hay historial (al **recargar la página**
  en la web o al abrir un enlace directo), lleva a la vista padre: un evento vuelve a Eventos, un grupo a Grupos, un
  gasto a su evento o grupo (o a la lista), Categorías y Bancos y tarjetas a Ajustes, las reglas e importaciones a Bancos y tarjetas, y el desglose a su evento o a Balances. Guardar o
  borrar un gasto, y borrar un evento o salir de un grupo, también vuelven ahí.

## Código

- `src/components/AppNav.tsx` (`NavShell`: barra lateral o de abajo; `backFallback`: flecha sin historial)
- `src/lib/nav.ts` (pestañas, vista padre de cada pantalla, `goBack`)
- `src/app/_layout.tsx` (el menú envuelve la pila con `layout`), `src/app/(tabs)/_layout.tsx` (sin barra propia)
- `src/components/KeyboardArea.tsx` y `src/lib/keyboard.ts` (sitio que deja el teclado en un `Modal`; todo `Modal` con un
  campo de texto debe usar `KeyboardArea`, o `Sheet`, que ya lo lleva)
- `src/components/sheetFocus.ts` (hace que `autoFocus` saque el teclado dentro de una hoja en Android)
- Pruebas: `src/lib/__tests__/nav.test.ts`, `src/lib/__tests__/keyboard.test.ts`
