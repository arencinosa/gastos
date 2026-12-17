# Aspecto visual

[← Volver al README](../../README.md)

La app sigue un pequeño sistema de diseño para que todas las pantallas se vean coherentes.

## Tipografía

- La letra es **Inter**, incluida en la app: se ve igual en Android, iOS y la web, también sin conexión. Si no
  llegara a cargar, la app sigue con la del sistema.
- Hay una sola **escala de tamaños** (`fs` en `src/lib/theme.ts`): 12, 13, 15, 17, 20, 24, 28, 34 y 48. Los textos
  del mismo nivel usan siempre el mismo tamaño.
- Los pesos que se usan son 400, 500, 600, 700 y 800, y la cursiva (gastos «en camino»).

## Colores

- Fondo gris muy claro con tarjetas blancas (en oscuro, casi negro con tarjetas gris carbón), texto casi negro y un
  gris para lo secundario. El color principal es el **azul del logo**; el verde se reserva para ingresos y
  reembolsos.
- Todo el texto cumple el contraste **WCAG AA (4,5:1)** sobre el fondo y las tarjetas, en los dos temas; una prueba lo
  comprueba (`src/lib/__tests__/theme.test.ts`).
- En el tema oscuro el azul principal es más claro, y el texto de los botones azules va en oscuro (`onColor` elige
  blanco o casi negro según el fondo).
- Los **colores de categoría** se ajustan al tema al dibujarlos (`readable`): en oscuro se aclaran los que se
  perderían (un azul marino, un marrón) y en claro se oscurece un amarillo demasiado pálido. El color guardado no
  cambia.

## Espacios y esquinas

- **Espaciado** en múltiplos de 4 (`space`) y **radios** de 4, 8, 12 y 16 (`radius`).
- Tarjetas con esquinas de 16; botones y campos de 12, con 44 px de alto como mínimo para tocarlos con comodidad.

## Iconos

- Los iconos de la app (menú, botones, avisos, datos de cada gasto) son **iconos de línea** de
  [Lucide](https://lucide.dev), que siguen el color del tema en vez de los emojis, que cambian de aspecto en cada
  sistema.
- Las categorías, eventos y objetivos siguen guardando un emoji, para poder elegir cualquiera. Al mostrarlos, los
  emojis habituales (los de las categorías por defecto, las sugerencias de eventos y objetivos…) se dibujan con su
  icono de línea equivalente, en el color de la categoría; los demás se ven como emoji.
- En la lista, cada gasto lleva su categoría como un cuadrado redondeado del color de la categoría con el icono dentro.

## Componentes

- **Botón +**: cuadrado redondeado (como los iconos de categoría) con una sombra suave del color principal; el de la
  cámara, más pequeño, encima. Las listas dejan sitio abajo para que la última fila se pueda subir por encima de los
  botones.
- **Buscador**: campo con la lupa delante y una X para borrar lo escrito.
- **Listas vacías**: un icono en un círculo, un título corto y una explicación (sin gastos, sin resultados de búsqueda,
  sin eventos, sin grupos).

## Opciones: «etiqueta → valor»

Cuando hay que elegir una opción de una lista (idioma, apariencia, periodo, evento, categoría en filtros, repetición,
quién pagó, orden de la lista…), se muestra una fila con la etiqueta y el valor elegido. Al tocar el valor se abre la
lista de opciones en una hoja, con buscador si son muchas. Se exceptúan las paletas de íconos y los atajos de una
sola acción (Hoy, Ayer, plantillas, lugares sugeridos), y las listas donde se marcan varios valores a la vez.

## Código

- Tokens: `src/lib/theme.ts` (`fs`, `space`, `radius`, `tabularNums`, colores claro y oscuro, `contrast`, `readable`, `onColor`)
- Letra: `src/components/Text.tsx` (`Text` y `TextInput` con Inter según el peso) y la carga en `src/app/_layout.tsx`
- Iconos: `src/components/Icon.tsx` (`Icon`, `Glyph`, `CategoryBadge`, `InlineIcon` y la tabla de emojis con icono)
- Opciones «etiqueta → valor»: `src/components/SelectField.tsx`
