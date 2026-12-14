# Grupos y gastos compartidos

[← Volver al README](../../README.md)

Para gastos con familia, pareja o amigos de viaje.

## Grupos e invitaciones

- Los grupos se gestionan en la pestaña **Grupos**. Cada uno tiene su propia moneda para las deudas.
- **Invitación por código**, que se comparte por correo, WhatsApp, etc. Caduca a los 14 días y se puede anular.
  Quien la recibe pega el código en **Grupos → Unirme**.
- Si está configurada la dirección de la web (`EXPO_PUBLIC_WEB_URL`), la invitación incluye además un enlace para
  unirse desde el navegador. Los enlaces `gastos://` no se abren desde las apps de mensajería, por eso el código
  va primero.
- Tu nombre visible para los demás miembros se elige en **Ajustes → Tu nombre en los grupos**.

## Gastos compartidos

- Un [evento](eventos.md) puede pertenecer a un grupo: sus gastos nuevos se reparten en ese grupo.
- En cada gasto compartido: **quién pagó** y el **reparto** a partes iguales, por porcentaje o por importes exactos.
- Las categorías y comercios son personales; el gasto guarda una copia del nombre para que lo vean los demás.

## Saldos

- Cuánto pagó cada uno, cuánto le corresponde y quién debe a quién.
- El **mínimo de transferencias** para saldar las cuentas.
- Cada transferencia se puede **marcar como pagada** (y borrar si fue un error).

## Totales

Inicio y [Balances](balances.md) muestran por defecto tus gastos personales más tu parte de los compartidos; en
Balances se puede ver también el total de cada grupo. El [CSV](exportar-csv.md) añade grupo, quién pagó y tu parte.

## Cifrado

El nombre del grupo, sus eventos, gastos y fotos se cifran con una **clave del grupo** creada en el dispositivo.

- Cada miembro guarda una copia de esa clave cifrada con su propia clave de cuenta.
- La invitación guarda otra copia cifrada con una clave derivada del código; el servidor solo conoce un resumen
  del código para encontrarla.
- Lo único en claro es el nombre que cada uno elige para los grupos.

Los cambios de otros miembros llegan al momento: ver [Sincronización](sincronizacion.md).

## Avisos de gastos nuevos

Cuando otro miembro añade un gasto en uno de tus grupos, recibes una notificación: «Nuevo gasto en «Familia» · Ana
añadió «Cena» (120,00 $). Tu parte: 40,00 $». Al tocarla se abre el gasto. Si llegan más de tres a la vez del
mismo grupo, se resumen en un solo aviso que abre el grupo. Se activa o desactiva en **Ajustes → Avisos de gastos
de grupo** (aparece cuando tienes algún grupo).

- **Cómo funciona**: el aviso se genera en tu dispositivo al recibir el gasto, porque el servidor no puede leerlo
  (está cifrado) y por tanto no puede redactarlo. Llega al momento mientras la app está abierta
  (con los cambios en tiempo real), o al abrirla la próxima vez.
- **No avisa** de tus propios gastos, de los que llegan al unirte a un grupo (su historial), ni de gastos creados
  hace más de tres días.
- **Con la app cerrada** no hay aviso: haría falta que el servidor enviara notificaciones push (con un token por
  dispositivo y una función en Supabase), y como no puede leer el gasto, solo podría decir «Hay un gasto nuevo en
  uno de tus grupos». Queda como mejora posible.
- **Sin permiso de notificaciones** (o en un navegador que no las admite), el aviso se muestra dentro de la app,
  igual que los [avisos de límites](limites-y-avisos.md).
- En Android, los avisos de grupo tienen su propio canal («Gastos de grupo») y se pueden silenciar aparte en los
  ajustes del sistema.

## Limitaciones

- Al quitar a alguien de un grupo, sus copias locales ya descargadas no se pueden borrar a distancia y la clave del
  grupo no se rota.

## Código

- Pantallas: `src/app/(tabs)/groups.tsx`, `src/app/group/[id].tsx`, `src/app/join.tsx`
- Lógica: `src/lib/groups.ts`, `src/lib/splits.ts`, `src/lib/keyring.ts`; editor: `src/components/SplitEditor.tsx`
- Avisos: `src/lib/groupAlerts.ts` (texto), `src/lib/groupWatch.ts` (envío), `src/lib/notify.ts`
- Migración: `supabase/migrations/20261214000000_groups.sql`
