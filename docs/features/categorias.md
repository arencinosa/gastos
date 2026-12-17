# Categorías

[← Volver al README](../../README.md)

## Predefinidas

- **Gastos**: restaurantes, cafés, bebidas, mercado, shopping, transporte, vuelos, alojamiento, turismo,
  actividades, entretenimiento, lavandería, cargos e impuestos, tasa de cambio y otros.
- **Ingresos**: salario, regalo y otros. Los ingresos no cuentan como gasto en los totales.

Cada categoría tiene ícono y todas se pueden editar o añadir en **Ajustes → Editar categorías**. El ícono se cambia
pulsándolo: se abre la lista de íconos, y debajo un campo para escribir cualquier otro emoji.

## Presupuesto mensual y anual

Cada categoría de gasto puede tener un presupuesto mensual y uno anual en tu moneda principal (y también el total de
todos los gastos), con su progreso, tarjetas en Inicio y avisos en los mismos umbrales que los límites de los eventos.
Ver [Límites y avisos](limites-y-avisos.md#presupuestos-mensuales-y-anuales).

## Categoría aprendida por comercio

Al elegir un comercio, la app propone la categoría que se usó con él la última vez.

## Movimientos del banco

Al importar extractos, la categoría se propone con reglas que aprenden de tus correcciones. Ver
[Bancos y tarjetas](bancos-y-tarjetas.md#categorías-automáticas-y-reglas-que-aprenden).

## En gastos compartidos

Las categorías y los comercios son personales. En los gastos de un [grupo](grupos.md) se guarda una copia del
nombre de la categoría para que los demás miembros la vean.

## Código

- Pantalla: `src/app/categories.tsx`
- Datos por defecto: `src/lib/categories.ts`, `src/lib/defaults.ts`
