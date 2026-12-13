# Eventos y viajes

[← Volver al README](../../README.md)

Un evento agrupa los gastos de un viaje, una celebración o cualquier periodo que quieras seguir por separado.

## Datos del evento

- Nombre, ícono, nota y **foto** (cifrada antes de subirse).
- **Fecha de inicio y fin**, con resumen de la duración.
- **Lugares**: países, regiones y ciudades, con sugerencias a partir de los lugares de sus gastos.
- **Moneda principal propia**: se propone al añadir gastos al evento y el total se calcula en ella.
- **Solo yo o un grupo**: un evento de un [grupo](grupos.md) es compartido y sus gastos nuevos se reparten en él.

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

## Código

- Pantallas: `src/app/(tabs)/events.tsx`, `src/app/event/[id].tsx`, `src/app/breakdown.tsx`
- Lógica: `src/lib/events.ts`, `src/lib/balances.ts`; análisis: `src/components/Analysis.tsx`
- Fotos: `src/lib/photos.ts`, `src/components/EventPhoto.tsx`
