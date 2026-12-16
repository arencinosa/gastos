# Sincronización y modo sin conexión

[← Volver al README](../../README.md)

## Local primero

Todo se guarda primero en el dispositivo (SQLite en el móvil, donde cada cambio escribe solo su fila; localStorage en la web) y la app funciona
igual sin conexión. Los cambios quedan en una cola y se suben al recuperar la conexión.

## Cómo se sincroniza

- **Subida** de los cambios pendientes, cifrados (ver [Privacidad](privacidad-y-cuenta.md)).
- **Descarga incremental** de lo que cambió desde la última vez, por la marca `synced_at` del servidor.
- **Conflictos**: gana la edición más reciente (`updated_at`).
- **Borrados lógicos** (`deleted_at`), para que también lleguen a los otros dispositivos.
- Se sincronizan gastos, eventos, categorías y comercios, además de los grupos y las preferencias (como los
  [datos visibles](lista-de-gastos.md#datos-visibles) y el [orden](lista-de-gastos.md#ordenar) de la lista).

## Al momento

- **Avisos en tiempo real** (Supabase Realtime): cuando otro dispositivo o miembro de un grupo sube un cambio, la
  app recibe un aviso y sincroniza. Los avisos respetan las políticas RLS y solo sirven como señal; el contenido
  sigue cifrado.
- **Deslizar hacia abajo** en la lista, o **Ajustes → Sincronizar ahora**.
- Un indicador compacto en la tarjeta de resumen de Inicio muestra el estado.

## Modo local (sin cuenta)

Con `EXPO_PUBLIC_SUPABASE_URL=off` la app funciona sin backend: los datos se quedan solo en el dispositivo.

## Al cerrar sesión

Se suben los cambios pendientes y se borran del dispositivo los datos locales y la clave de la cuenta.

## Código

- `src/lib/store.ts` (base local y cola), `src/lib/sync.ts`, `src/lib/merge.ts`, `src/lib/session.tsx`
- Indicador: `src/components/SyncBadge.tsx`
- Migración de Realtime: `supabase/migrations/20261213020000_realtime.sql`
