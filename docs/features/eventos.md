# Eventos y viajes

[← Volver al README](../../README.md)

Un evento agrupa los gastos de un viaje, una celebración o cualquier periodo que quieras seguir por separado.

## Datos del evento

- Nombre, ícono, nota y **foto** (cifrada antes de subirse).
- **Tipo** (opcional): negocio, turismo, vacaciones, fiesta, taller, congreso, familia o deporte. Va cifrado con el
  resto de datos del evento.
- **Encaje de la foto en la lista**: rellenar (recorta lo que sobra, por defecto), ajustar (se ve entera) o estirar.
  El formulario muestra cómo quedará la tarjeta.
- El tipo y el encaje se eligen con una fila «etiqueta → valor»: al tocar el valor se abre la lista de opciones.
- **Fecha de inicio y fin**, con resumen de la duración.
- **Lugares**: países, regiones y ciudades, con sugerencias a partir de los lugares de sus gastos.
- **Moneda principal propia**: se propone al añadir gastos al evento y el total se calcula en ella.
- **Solo yo o un grupo**: un evento de un [grupo](grupos.md) es compartido y sus gastos nuevos se reparten en él.
- **Fuera de los gastos globales** (opcional): sus gastos no suman en Hoy, Este mes ni el análisis de la
  [lista de gastos](lista-de-gastos.md), ni en [Balances](balances.md) mientras no elijas ese evento. Siguen contando
  en el propio evento y en su límite. Útil para una boda, una obra o un viaje que pagas aparte.
  - **Ocultar de la lista de Gastos** (opcional, solo si no cuenta en los globales): sus gastos dejan de aparecer
    en la lista principal y se ven solo dentro del evento.
  - Las dos opciones van cifradas con el resto de datos del evento.

## Lista de eventos

- Agrupada en **en curso, próximos y pasados**.
- Cada evento es una tarjeta con su **foto a la izquierda** (o, si no tiene, su ícono o el de su tipo), el nombre,
  el tipo, las fechas, el número de gastos, los lugares y el total.
- **Filtro por tipo**: si hay eventos de dos tipos o más, arriba aparecen los tipos usados para ver solo los de uno.

## Pantalla del evento

- **Tarjetas**: total, promedio por día (hasta hoy si el evento está en curso) y el gasto de hoy o el día de más
  gasto. El promedio respeta los gastos marcados como [fuera del promedio](registro-de-gastos.md#fuera-del-promedio).
- **Gasto por día**, con los gastos [repartidos en varios días](registro-de-gastos.md#repartir-en-varios-días)
  distribuidos.
- **Antes, durante y después**: cada gasto se asigna al evento de forma explícita, así que entran las reservas
  previas y los pagos posteriores, y se distinguen.
- **Análisis** comparativo con gráfico circular por categoría, país, ciudad, fase (antes/durante/después), semana
  o comercio.
- Cada fila de los resúmenes abre su **desglose** con los gastos que la forman.
- Botones para añadir un gasto al evento, editarlo y [exportar su CSV](exportar-csv.md).

## Buscar gastos en las fechas del evento

En la sección **Gastos** del evento, **Buscar en estas fechas** lista los gastos registrados en esas fechas que aún
no están en el evento, para marcar los que le pertenecen y añadirlos de una vez.

- Rango: **Fechas del evento**, **Una semana antes y después** o **Desde un mes antes** (para reservas).
- Vienen marcados los que no tienen evento y caen dentro de las fechas del evento. Los del margen se dejan sin
  marcar, y los que ya están en otro evento lo indican: si se marcan, cambian de evento.
- Si el evento es de un grupo, se ofrece repartir también los gastos en él.

También se pueden pasar gastos a un evento desde la lista, seleccionando varios: ver
[Lista de gastos](lista-de-gastos.md#seleccionar-varios).

## Código

- Pantallas: `src/app/(tabs)/events.tsx`, `src/app/event/[id].tsx`, `src/app/breakdown.tsx`
- Lógica: `src/lib/events.ts`, `src/lib/balances.ts`; análisis: `src/components/Analysis.tsx`
- Buscar gastos por fechas: `src/components/DiscoverSheet.tsx`, `src/lib/assign.ts`
- Fotos: `src/lib/photos.ts`, `src/components/EventPhoto.tsx`
