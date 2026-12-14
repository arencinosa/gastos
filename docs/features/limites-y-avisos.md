# Límites y avisos

[← Volver al README](../../README.md)

Cada [evento](eventos.md) puede tener un límite de gasto, con un límite diario automático y avisos al acercarse o
pasarse.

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
- Cada día ajustado (✎) puede volver al **reparto automático**.
- Si los días ajustados suman más de lo disponible, la tarjeta del límite lo avisa.

## Seguimiento

- Tarjeta **Límite** en el evento: gastado frente al límite, lo que queda y, con el viaje en curso, el **ritmo**:
  cuánto se puede gastar cada día que queda para no pasarse.
- Cada día muestra gastado frente a su límite, en verde, naranja (desde el 80 %) o rojo (pasado).
- En **Inicio**, una tarjeta por cada viaje en curso con el progreso de hoy y del viaje.

## Avisos

- Al llegar al **80 %** y al **100 %** del límite del evento y del límite de hoy, una sola vez por nivel. Si cambias
  el límite, se vuelve a avisar con el nuevo.
- En el móvil, notificación del sistema (`expo-notifications`, funciona en Expo Go); en la web, notificación del
  navegador. Tocarla abre el evento.
- Como los datos están cifrados de extremo a extremo, los avisos se calculan en cada dispositivo: llegan con la app
  abierta o al abrirla, también por cambios sincronizados de otros miembros del grupo.
- Se desactivan en **Ajustes → Avisos de límites**.

## Código

- Lógica: `src/lib/budget.ts` (reparto, estado y avisos), pruebas en `src/lib/__tests__/budget.test.ts`
- Vigilancia y notificaciones: `src/lib/budgetWatch.ts`, `src/lib/notify.ts`, `src/lib/notify.web.ts`
- Interfaz: `src/components/Budget.tsx`, `src/app/event/[id].tsx`
