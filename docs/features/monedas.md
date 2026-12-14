# Varias monedas

[← Volver al README](../../README.md)

Cada gasto guarda su **importe y moneda originales** y su **conversión a la moneda principal** (CAD por defecto,
se cambia en Ajustes).

- El tipo de cambio es el de la **fecha del gasto**, de [Frankfurter](https://frankfurter.dev) (datos diarios del
  Banco Central Europeo, sin clave). Para un fin de semana o festivo se usa el último publicado.
- Sin conexión, el gasto se guarda sin conversión y esta se completa al recuperar la conexión.
- El tipo de cambio se puede **corregir a mano** (por ejemplo, para usar el que aplicó el banco).
- Cada [evento](eventos.md) puede tener su propia moneda principal: se propone al añadir gastos al evento y el
  total del evento se calcula en ella.
- Los [grupos](grupos.md) tienen también su propia moneda para las deudas.
- En la [lista de gastos](lista-de-gastos.md) se puede mostrar el importe en la otra moneda.

## Código

- `src/lib/fx.ts` (tipos de cambio), `src/lib/currencies.ts`, `src/lib/money.ts`
- Selector: `src/components/CurrencyPicker.tsx`
