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

## Tendencias

Al final de la pestaña, la tarjeta **Tendencias** resume en frases lo que se repite en todo el historial
(no depende del periodo ni de los filtros, pero sí de si miras tus gastos o los de un grupo):

- **Gastos recurrentes** por comercio, por nombre o por categoría: «Sueles gastar unos 50 $ en Petro-Canada cada
  dos semanas», «Pagas 15,99 $ en Netflix cada mes». Reconoce ritmos semanales, quincenales, mensuales, cada dos o
  tres meses, anuales o cada N días, con el importe típico (mediana) y la fecha esperada de la próxima vez. Pide al
  menos 3 repeticiones (4 si el ritmo es corto), intervalos parecidos y que el patrón siga vivo.
- **Hábitos semanales**: lo que se compra varias veces por semana sin día fijo (p. ej. el mercado), como promedio
  por semana.
- **Cambios por categoría**: promedio mensual de los últimos 3 meses completos frente a los 3 anteriores, si cambia
  al menos un 25 %.
- **Promedio mensual** y **día de la semana** en que más gastas, si destaca.

Las filas de un comercio o categoría abren su desglose. Los ingresos y los traspasos no cuentan.

## Personal y compartido

Por defecto se cuentan tus gastos personales más **tu parte** de los compartidos. También se puede ver el total de
cada [grupo](grupos.md).

## Código

- Pantalla: `src/app/(tabs)/balances.tsx`, `src/app/breakdown.tsx`, `src/components/Trends.tsx`
- Lógica: `src/lib/balances.ts`, `src/lib/trends.ts` (tendencias; `detectRecurring` sirve también para proyectar), `src/lib/spread.ts`, `src/lib/dates.ts`
- Los cálculos se hacen en el dispositivo, porque el servidor solo tiene datos cifrados.
