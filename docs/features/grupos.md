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

## Limitaciones

- Al quitar a alguien de un grupo, sus copias locales ya descargadas no se pueden borrar a distancia y la clave del
  grupo no se rota.

## Código

- Pantallas: `src/app/(tabs)/groups.tsx`, `src/app/group/[id].tsx`, `src/app/join.tsx`
- Lógica: `src/lib/groups.ts`, `src/lib/splits.ts`, `src/lib/keyring.ts`; editor: `src/components/SplitEditor.tsx`
- Migración: `supabase/migrations/20261214000000_groups.sql`
