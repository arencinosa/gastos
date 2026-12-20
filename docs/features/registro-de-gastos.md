# Registro de gastos

[← Volver al README](../../README.md)

Anotar un gasto debe llevar unos segundos. Solo el nombre y el importe son obligatorios; el resto se propone solo
o se puede completar después.

## Datos de un gasto

| Campo | Detalle |
| --- | --- |
| Nombre | Lo principal en las listas. Autocompleta con nombres usados antes. A su izquierda está el ícono de la categoría elegida. |
| Importe | Los **reembolsos** se anotan como importes negativos y se pueden vincular al gasto que devuelven (ver abajo). |
| Moneda | Selector con banderas. Ver [Varias monedas](monedas.md). |
| Categoría | Se elige pulsando el ícono junto al nombre, que despliega la lista. Ver [Categorías](categorias.md). Se propone la última usada con el mismo comercio. |
| Comercio | Con autocompletado. Las variantes del mismo comercio ("MERCADONA 1234", "Mercadona") se agrupan. |
| Fecha y hora | Calendario y reloj del sistema. |
| Evento | Viaje o evento al que pertenece. Ver [Eventos y viajes](eventos.md). |
| Lugar | País y ciudad, con bandera. |
| Nota | Texto libre. |
| Etiquetas | Libres, como `#deducible #trabajo`. Ver [Etiquetas](etiquetas.md). |

Los gastos también pueden llegar de un extracto del banco, ya categorizados. Ver [Bancos y tarjetas](bancos-y-tarjetas.md).

## Reembolsos

Al marcar **Es un reembolso o devolución**, el formulario pide qué gasto devuelve: propone primero los del mismo
comercio y por el mismo importe, de hasta un año antes, y si hay uno evidente lo sugiere con un toque. Al vincularlo,
el reembolso toma la categoría y el evento del original si aún no tenía.

Un reembolso vinculado **no cuenta en el mes en que entró**: se descuenta del gasto original, que pasa a contar solo
lo que de verdad costó, en su fecha, su categoría y su evento (si se devolvió todo, deja de contar). Así se calculan
el total del mes, el análisis, la comparación con el mes anterior, los balances, las tendencias, la proyección, los
presupuestos y el informe mensual. En la lista, los dos se siguen viendo tal como ocurrieron: el reembolso lleva el
ícono ↩ con la fecha del gasto que devuelve, y el original, el mismo ícono. Si el reembolso es en otra moneda, se
compara en la moneda principal; mientras falte el tipo de cambio, cuenta en su fecha. Sin vincular, un reembolso
cuenta en su propia fecha, como antes.

Al importar un extracto, un abono por el importe exacto de una compra anterior del mismo comercio se vincula solo.

El vínculo viaja cifrado dentro del gasto, así que no requiere migración.

## Plantillas

Para los gastos que se repiten (el café de cada mañana, el metro, el alquiler), se rellena el gasto una vez y se
pulsa **Guardar como plantilla**. Al añadir un gasto, el icono **Plantilla** de la fila de arriba (junto a escáner,
cámara y archivo) despliega las plantillas, las más usadas primero: un toque rellena nombre, importe, moneda, categoría, comercio, nota, grupo y reparto, y solo queda
revisar y guardar. La fecha, la hora, el lugar y el evento son siempre los del momento. Si una plantilla no lleva
importe, se escribe cada vez.

Guardar otra plantilla con el mismo nombre la actualiza. En **Ajustes → Plantillas de gastos** se ven todas, con
cuántas veces se usaron, y se pueden usar o borrar. Se sincronizan cifradas entre tus dispositivos y son personales:
si dejas un grupo, la plantilla sigue funcionando pero sin el reparto.

Requiere la migración `20261217000100_expense_templates.sql`. Hasta entonces, las plantillas funcionan en el
dispositivo y se suben al aplicarla.

## Lugar automático

Al crear un gasto, la app toma el país y la ciudad del GPS (con permiso de ubicación), y se pueden editar. También
se puede buscar un lugar en OpenStreetMap (Nominatim, con Photon de respaldo) o usar la ubicación actual. Los
países escritos a mano se reconocen por su nombre en español, inglés o el idioma local, para mostrar la bandera
correcta y no duplicarlos en los resúmenes.

Si el gasto es de un evento, se propone el lugar del evento en esa fecha (ver
[lugares con fechas](eventos.md#lugares-con-fechas)). El GPS manda en los gastos de hoy; en los de otro día, el
lugar del evento. Debajo aparecen los demás lugares del evento en esa fecha para elegirlos con un toque.

## Evento sugerido

Si la fecha del gasto cae dentro de un evento, la app lo sugiere. La asignación es siempre explícita, para que
también entren reservas hechas antes del viaje y pagos posteriores.

## Repartir en varios días

Un gasto puede repartirse a partes iguales en N días seguidos (por ejemplo, el alojamiento de una semana). En los
resúmenes, cada día cuenta su parte, también al filtrar por fechas, y el gasto sigue contando una sola vez en los
totales. El reparto en céntimos suma exactamente el importe original.

## Fuera del promedio

Un gasto se puede marcar para que no cuente en el promedio diario (por ejemplo, los vuelos), sin dejar de contar
en los totales.

## Papelera

Borrar un gasto no lo elimina del todo: pasa a la **papelera** y abajo aparece «Gasto movido a la papelera ·
Deshacer» durante unos segundos. Los pagos entre miembros de un grupo funcionan igual.

En **Ajustes → Datos → Papelera** están los gastos borrados en los últimos 30 días, del más reciente al más
antiguo, con los días que les quedan. Cada uno se puede **recuperar** tal como estaba (con su recibo, evento,
reparto y categoría) o **borrar para siempre**, y la papelera se puede **vaciar** entera. Lo que pasa de 30 días se
borra para siempre solo.

- La papelera se sincroniza: un gasto borrado en el móvil se puede recuperar desde la web, y en un grupo cualquier
  miembro puede recuperar un gasto compartido.
- El recibo se conserva mientras el gasto está en la papelera y se borra del almacenamiento al borrarlo para
  siempre.
- Borrar para siempre deja una marca cifrada (`purged_at`) en el gasto ya borrado, para que los demás dispositivos
  también lo quiten de su papelera.

## Código

- Pantalla: `src/app/expense/[id].tsx`
- Comercios: `src/lib/merchants.ts`; lugares: `src/lib/location.ts`, `src/lib/places.ts`, `src/lib/countries.ts`
- Reparto en días: `src/lib/spread.ts`
- Plantillas: `src/lib/templates.ts`, `src/app/templates.tsx`; migración `supabase/migrations/20261217000100_expense_templates.sql`
- Papelera: `src/lib/trash.ts`, `src/app/trash.tsx`
