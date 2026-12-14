# Etiquetas

[← Volver al README](../../README.md)

Etiquetas libres para marcar gastos que cruzan categorías, como `#deducible`, `#trabajo` o `#reembolsable`.

## Poner etiquetas

En el [formulario del gasto](registro-de-gastos.md), el campo **Etiquetas** acepta varias separadas por espacios
o comas, con o sin `#`: `#deducible #trabajo` y `deducible, trabajo` son lo mismo. Debajo aparecen las etiquetas
ya usadas, de la más usada a la menos; tocar una la añade o la quita.

- No distinguen mayúsculas ni acentos: `#Médico` y `#medico` son la misma etiqueta.
- Los espacios dentro de una etiqueta se cambian por guiones; como mucho 40 caracteres.

## Filtrar y buscar

En la [lista de gastos](lista-de-gastos.md), bajo **Ordenar por**, la fila **Etiqueta** muestra las que usas.
Al elegir una, la lista solo muestra los gastos que la llevan y, encima, cuántos son y cuánto suman (tus gastos
y tu parte de los compartidos). El filtro se combina con la búsqueda y con cualquier orden, y es propio de la
pantalla: al volver a abrir la app se muestran todas.

En la búsqueda, `#dedu` encuentra los gastos con una etiqueta que empieza así, y `#deducible taxi` los que tienen
esa etiqueta y dicen «taxi».

Las etiquetas se muestran bajo el nombre de cada gasto; se pueden ocultar o mover en **Ajustes → Lista de
gastos**.

## Privacidad

Las etiquetas van cifradas dentro del gasto, como la nota. En un gasto compartido, los miembros del grupo las ven.

## Exportar

El [CSV](exportar-csv.md) tiene una columna `etiquetas`, separadas por espacios y sin `#`.

## Código

- Lógica: `src/lib/tags.ts`
- Formulario: `src/app/expense/[id].tsx`, lista y filtro: `src/app/(tabs)/index.tsx`, fila: `src/components/ExpenseRow.tsx`
