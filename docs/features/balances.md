# Balances

[← Volver al README](../../README.md)

La pestaña **Balances** resume en qué se fue el dinero.

- **Agrupar por**: categoría, día, semana, mes, evento, país, ciudad o comercio.
- **Periodo**: este mes, el mes pasado, últimos 30 días, este año, todo o un rango personalizado.
- **Filtros** por evento y categoría. Sin evento elegido, no cuentan los eventos marcados [fuera de los gastos
  globales](eventos.md#datos-del-evento) (se indica debajo del total).
- **Promedio diario** del periodo, sin los gastos marcados como
  [fuera del promedio](registro-de-gastos.md#fuera-del-promedio).
- Los gastos [repartidos en varios días](registro-de-gastos.md#repartir-en-varios-días) reparten su importe
  entre esos días, también al filtrar por fechas.
- Cada fila abre su **desglose** con los gastos que la forman.
- Los ingresos no cuentan como gasto.
- Arriba, la tarjeta **📈 Proyección** dice cuánto se prevé al cerrar el mes y abre la
  [proyección de gastos](proyeccion.md).

## Personal y compartido

Por defecto se cuentan tus gastos personales más **tu parte** de los compartidos. También se puede ver el total de
cada [grupo](grupos.md).

## Código

- Pantalla: `src/app/(tabs)/balances.tsx`, `src/app/breakdown.tsx`
- Lógica: `src/lib/balances.ts`, `src/lib/spread.ts`, `src/lib/dates.ts`
- Los cálculos se hacen en el dispositivo, porque el servidor solo tiene datos cifrados.
