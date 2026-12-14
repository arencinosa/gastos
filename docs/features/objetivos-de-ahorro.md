# Objetivos de ahorro

[← Volver al README](../../README.md)

Ponte una meta (un viaje, un fondo de emergencia, un coche) y apunta lo que vas apartando para ver cuánto llevas y
cuánto te falta.

Está en **Balances → Objetivos de ahorro** (el resumen aparece al final de Balances, en la vista de tus gastos) y en
**Ajustes → Datos → Objetivos de ahorro**.

## Crear un objetivo

Cada objetivo tiene nombre, ícono, meta (importe a reunir), moneda (por defecto la principal) y, si se quiere, una
**fecha límite**.

## Aportes y retiradas

- **Aportar** apunta lo que apartaste, con fecha y una nota opcional.
- **Retirar** apunta lo que sacaste del ahorro (se guarda como un aporte negativo).
- En **Aportes** se ve el historial, del más reciente al más antiguo, y se puede borrar un apunte equivocado.

Los aportes no son gastos: no cambian tus totales ni tus balances.

## Progreso y ritmo

Cada objetivo muestra lo ahorrado, el porcentaje, lo que falta y lo aportado este mes, con una barra de color:

| Color | Significa |
| --- | --- |
| Azul | En marcha (sin fecha límite) o al ritmo |
| Naranja | Vas por detrás de lo que deberías llevar a estas alturas |
| Rojo | La fecha límite pasó sin llegar a la meta |
| Verde | Meta alcanzada |

- **Con fecha límite**: cuánto hay que apartar cada mes para llegar a tiempo, y si vas al ritmo. «Al ritmo» compara
  lo ahorrado con lo que llevarías ahorrando lo mismo cada día desde que empezó el objetivo (su creación o el primer
  aporte, lo que sea antes) hasta la fecha límite.
- **Sin fecha límite**: el mes en que la alcanzarás si sigues ahorrando como hasta ahora.

Los objetivos activos se ordenan por fecha límite (los más cercanos primero), luego los alcanzados.
**Archivar** (en Editar) los aparta de la lista sin borrarlos; se pueden reactivar.

## Privacidad y sincronización

Los objetivos se guardan en el dispositivo y se sincronizan entre tus dispositivos en la tabla `savings_goals`,
cifrados como el resto de tus datos: el servidor no ve nombres, metas, fechas ni aportes. Son personales, no se
comparten en los grupos. Si el servidor aún no tiene la migración `20261216000200_savings_goals.sql`, los objetivos
funcionan en el dispositivo y se suben cuando se aplique.

El cálculo está en `src/lib/savings.ts`, con pruebas en `src/lib/__tests__/savings.test.ts`.
