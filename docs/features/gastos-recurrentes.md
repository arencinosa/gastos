# Gastos recurrentes

[← Volver al README](../../README.md)

Para el alquiler, las suscripciones, las cuotas o cualquier gasto que se repite: se anota una vez, se elige cada
cuánto se repite y la app crea sola el gasto de cada periodo, con los mismos datos.

## Crear uno

Al añadir o editar un gasto, en **Repetir** se elige la frecuencia: cada semana, cada 2 semanas, cada mes, cada
3 meses o cada año. Ese gasto es la primera repetición; las siguientes caen el mismo día de la semana o del mes
(si el mes es más corto, el último día: un alquiler del 31 se anota el 28 de febrero). Si la fecha es pasada, se
anotan también las repeticiones que faltan hasta hoy.

Cada repetición es un gasto normal: cuenta en los balances, los límites y el grupo, se puede editar o borrar sin
afectar a las demás, y en la lista lleva el ícono de repetir. Copia el nombre, el importe y la moneda, la categoría, el
comercio, el lugar, la nota, si cuenta en el promedio diario y, si es compartido, el grupo, quién pagó y el
reparto. No se asigna a ningún evento.

## Gestionarlos

En **Ajustes → Gastos recurrentes** están todos, con el importe, la frecuencia y la próxima fecha. Desde ahí se
puede cambiar el nombre, el importe (un reparto por importes exactos se ajusta en proporción) y la frecuencia
(la nueva empieza en la próxima repetición), ponerles fecha de fin, pausarlos (al reanudar no se anota lo que
tocaba durante la pausa) o terminar la serie. Los gastos ya creados no cambian.

Para cambiar la categoría, el lugar o el reparto, se edita uno de sus gastos y se marca **Aplicar los cambios
también a las próximas repeticiones**.

## Cómo funciona

- La serie se guarda en la tabla `recurring` (migración `20261216000000_recurring.sql`), cifrada como el resto:
  el servidor no ve el importe, la frecuencia ni el grupo. Es personal, como las reglas de los bancos; el grupo en
  el que se comparte cada repetición va dentro del contenido cifrado.
- Los gastos los crea el dispositivo: sin cuenta, al abrir la app y cada pocos minutos; con cuenta, justo después
  de descargar los cambios, para no rehacer una repetición que otro dispositivo ya creó y se editó o borró.
- Cada repetición tiene un id derivado de la serie y la fecha, igual en todos los dispositivos: si dos la crean a
  la vez, se funden en un solo gasto. Como fecha de última edición lleva la de la repetición, así que cualquier
  cambio hecho a mano gana al sincronizar.
- Si la moneda no es la principal, el tipo de cambio de ese día se completa al sincronizar, como con los gastos
  anotados sin conexión.
- Si el servidor aún no tiene la migración, las series se guardan en el dispositivo y se suben cuando se aplique.
