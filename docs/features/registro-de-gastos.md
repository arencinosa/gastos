# Registro de gastos

[← Volver al README](../../README.md)

Anotar un gasto debe llevar unos segundos. Solo el nombre y el importe son obligatorios; el resto se propone solo
o se puede completar después.

## Datos de un gasto

| Campo | Detalle |
| --- | --- |
| Nombre | Lo principal en las listas. Autocompleta con nombres usados antes. |
| Importe | Los **reembolsos** se anotan como importes negativos. |
| Moneda | Selector con banderas. Ver [Varias monedas](monedas.md). |
| Categoría | Ver [Categorías](categorias.md). Se propone la última usada con el mismo comercio. |
| Comercio | Con autocompletado. Las variantes del mismo comercio ("MERCADONA 1234", "Mercadona") se agrupan. |
| Fecha y hora | Calendario y reloj del sistema. |
| Evento | Viaje o evento al que pertenece. Ver [Eventos y viajes](eventos.md). |
| Lugar | País y ciudad, con bandera. |
| Nota | Texto libre. |
| Etiquetas | Libres, como `#deducible #trabajo`. Ver [Etiquetas](etiquetas.md). |

Los gastos también pueden llegar de un extracto del banco, ya categorizados. Ver [Bancos y tarjetas](bancos-y-tarjetas.md).

## Lugar automático

Al crear un gasto, la app toma el país y la ciudad del GPS (con permiso de ubicación), y se pueden editar. También
se puede buscar un lugar en OpenStreetMap (Nominatim, con Photon de respaldo) o usar la ubicación actual. Los
países escritos a mano se reconocen por su nombre en español, inglés o el idioma local, para mostrar la bandera
correcta y no duplicarlos en los resúmenes.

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
- Papelera: `src/lib/trash.ts`, `src/app/trash.tsx`
