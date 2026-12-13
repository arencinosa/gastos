# Idiomas

[← Volver al README](../../README.md)

La app está en **español, inglés y francés**.

- Por defecto usa el **idioma del dispositivo** (español si es español, francés si es francés, inglés en los demás
  casos).
- En **Ajustes → Idioma** se puede fijar uno: Automático, Español, English o Français. La elección se sincroniza
  cifrada entre dispositivos.
- Fechas, importes (`1 234,50 €` o `€1,234.50`), plurales y duraciones se adaptan al idioma.
- Las **categorías por defecto** se muestran traducidas mientras conserven su nombre original. Las que renombres
  se muestran tal cual. Los nombres de las monedas también se traducen.
- La búsqueda de lugares y la ubicación en la web piden los nombres en el idioma elegido.

## Añadir o traducir textos

Escribe el texto en español dentro de `t()`, con las variables entre llaves, por ejemplo
`t('Te deben {x}', { x })`. Después añade su traducción en `src/lib/i18n.en.ts` y `src/lib/i18n.fr.ts`.
Las pruebas fallan si algún texto marcado con `t()` o `plural()` no tiene traducción, o si el inglés y el
francés no traducen los mismos textos.

## Código

- `src/lib/i18n.ts` (`t`, `categoryName`, idioma), `src/lib/i18n.en.ts`, `src/lib/i18n.fr.ts`
- Formatos: `src/lib/dates.ts`, `src/lib/money.ts`
- Pruebas: `src/lib/__tests__/i18n.test.ts`
