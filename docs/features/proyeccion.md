# Proyección de gastos

[← Volver al README](../../README.md)

En **Balances → 📈 Proyección** la app estima cuánto vas a gastar de aquí en adelante a partir de lo que ya has
anotado. La tarjeta de acceso ya dice cuánto se prevé al cerrar el mes en curso.

Todo se calcula en el dispositivo, igual que los balances: el servidor sigue sin ver los importes.

## Hasta cuándo

**Fin de mes**, **3 meses**, **6 meses** o **12 meses**, siempre desde mañana hasta el último día del mes que toque.

## Según qué patrón

Las tres referencias de tiempo se calculan a la vez y se muestran lado a lado; tocar una la elige.

| Patrón | Cómo calcula cada día futuro | Necesita |
| --- | --- | --- |
| Semanal | Promedio de ese día de la semana en las últimas 8 semanas (los sábados de compra, las cenas del viernes) | 2 semanas de gastos |
| Mensual (por defecto) | Promedio de ese día del mes en los últimos 6 meses completos (el alquiler del día 1, la factura del 15). El 31 solo se promedia entre los meses que lo tienen | 1 mes completo |
| Anual | Lo gastado en ese mismo mes en años anteriores (hasta 3), repartido entre sus días (diciembre, el viaje de cada verano) | 1 mes completo de hace un año |

- Los gastos marcados [fuera del promedio](registro-de-gastos.md#fuera-del-promedio) (vuelos, reservas grandes)
  no se repiten en los patrones semanal y mensual. En el anual sí, porque un viaje de cada año suele volver.
- Los [repartidos en varios días](registro-de-gastos.md#repartir-en-varios-días) cuentan una parte en cada día.
- Un mes en el que empezaste a anotar a mitad no se usa como mes completo.
- Si un patrón aún no tiene historial suficiente, su tarjeta dice qué le falta.

## Qué muestra

- **Total previsto** del periodo y en qué historial se basa.
- **Gastado este mes**, lo previsto **al cerrar el mes** y, con más de un mes, el total **con lo gastado este mes**.
- **Gráfico por mes, real frente a proyección**: barras con lo gastado en los 5 meses anteriores y en el actual, y
  una línea de puntos con la proyección de cada mes, también de los futuros. En los meses pasados y en el actual, la
  línea muestra lo que preveía el patrón al empezar ese mes, solo con lo que se sabía entonces, para ver si acertó.
  Tocar un mes muestra sus cifras.
- **Previsto por categoría**. Cada fila abre los gastos de esa categoría en el historial usado.

Cuenta tus gastos personales y tu parte de los compartidos, en tu moneda principal. Los ingresos no cuentan.
