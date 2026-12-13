# Categorías

[← Volver al README](../../README.md)

## Predefinidas

- **Gastos**: restaurantes, cafés, bebidas, mercado, shopping, transporte, vuelos, alojamiento, turismo,
  actividades, entretenimiento, lavandería, cargos e impuestos, tasa de cambio y otros.
- **Ingresos**: salario, regalo y otros. Los ingresos no cuentan como gasto en los totales.

Cada categoría tiene ícono y todas se pueden editar o añadir en **Ajustes → Editar categorías**.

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
