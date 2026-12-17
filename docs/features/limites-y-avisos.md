# Límites y avisos

[← Volver al README](../../README.md)

Cada [evento](eventos.md) puede tener un límite de gasto, con un límite diario automático y avisos al acercarse o
pasarse. Además puedes poner [presupuestos mensuales y anuales](#presupuestos-mensuales-y-anuales), para todos los
gastos y para cada [categoría](categorias.md).

## Límite del evento

- Se pone en la **moneda del evento**, al crearlo o editarlo, o con «Poner límite» en su pantalla.
- Cuenta **todo lo del evento**, también las reservas previas y los pagos posteriores.
- En un evento de un [grupo](grupos.md), el límite es compartido y cuenta el total del evento.
- No necesita migración: el límite viaja cifrado dentro del evento.

## Límite diario automático

- Del límite se descuenta lo que no es del día a día: los gastos antes o después de las fechas del viaje y los
  marcados como [fuera del promedio](registro-de-gastos.md#fuera-del-promedio) (vuelos, reservas grandes).
- Lo que queda se **reparte por igual** entre los días del evento, en céntimos exactos.
- Los gastos [repartidos en varios días](registro-de-gastos.md#repartir-en-varios-días) cuentan su parte en cada día.

## Ajustar un día

- En **Por día › Ajustar límites**, toca un día para cambiar su límite. Los demás días se reparten lo que quede.
- Cada día ajustado (icono de lápiz) puede volver al **reparto automático**.
- Si los días ajustados suman más de lo disponible, la tarjeta del límite lo avisa.

## Seguimiento

- Tarjeta **Límite** en el evento: gastado frente al límite, lo que queda y, con el viaje en curso, el **ritmo**:
  cuánto se puede gastar cada día que queda para no pasarse.
- Cada día muestra gastado frente a su límite, en verde, naranja (desde el 80 %) o rojo (pasado).
- En **Inicio**, una tarjeta por cada viaje en curso con el progreso de hoy y del viaje.

## Presupuestos mensuales y anuales

- En **Ajustes → Editar categorías**, la tarjeta **Todos los gastos** tiene un **Presupuesto mensual** y un
  **Presupuesto anual** para el total, y cada categoría de gasto tiene los mismos dos campos. Todos en tu moneda
  principal; vacío, no hay presupuesto. Las categorías de ingreso y las archivadas no lo usan.
- Cuentan tus gastos en el mes o el año natural: tu parte de los compartidos y, de los
  [repartidos en varios días](registro-de-gastos.md#repartir-en-varios-días), solo los días de ese periodo. Los gastos
  sin tipo de cambio aún no cuentan. El total cuenta todos los gastos (también los sin categoría) menos los ingresos.
  Tampoco cuentan los gastos de eventos marcados [fuera de los gastos globales](eventos.md#datos-del-evento).
- Debajo de cada campo, gastado este mes o este año frente al presupuesto, con el mismo color que los límites.
- En **Inicio**, las tarjetas **Presupuestos de {mes}** y **Presupuestos de {año}** muestran el total y las categorías
  con presupuesto; tocar uno abre sus gastos del periodo y «Editar» lleva a Categorías.
- No necesitan migración: el de cada categoría viaja cifrado dentro de la categoría y el total, en las preferencias
  cifradas; ambos se sincronizan entre tus dispositivos.

## Avisos

- Al llegar a cada umbral (por defecto **80 %** y **100 %**) del límite del evento, del límite de hoy y de cada
  presupuesto mensual o anual, una sola vez por nivel. Si cambias el límite o el presupuesto, o empieza un mes o un
  año nuevo, se vuelve a avisar. Los avisos anuales se recuerdan todo el año (los demás, 60 días).
- En el móvil, notificación del sistema (`expo-notifications`, funciona en Expo Go); en la web, notificación del
  navegador. Tocarla abre el evento, o los gastos del presupuesto en el mes o el año.
- En Android, la notificación lleva en la barra de estado el logo como una moneda maciza (`assets/notification-icon.png`,
  hecho a partir de `assets/notification-icon.svg`), y en el panel de notificaciones se tiñe del azul de la app.
- Como los datos están cifrados de extremo a extremo, los avisos se calculan en cada dispositivo: llegan con la app
  abierta o al abrirla, también por cambios sincronizados de otros miembros del grupo.
- Se desactivan en **Ajustes → Avisos de límites**.

## Código

- Lógica: `src/lib/budget.ts` (reparto, estado y avisos), pruebas en `src/lib/__tests__/budget.test.ts`
- Vigilancia y notificaciones: `src/lib/budgetWatch.ts`, `src/lib/notify.ts`, `src/lib/notify.web.ts`
- Presupuestos mensuales y anuales: `categoryBudgets` y `categoryAlerts` en `src/lib/budget.ts`; el total se guarda en `totalBudget` (preferencias sincronizadas)
- Interfaz: `src/components/Budget.tsx`, `src/app/event/[id].tsx`, `src/app/categories.tsx`
