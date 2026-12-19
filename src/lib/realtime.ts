import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

let seq = 0;

/**
 * Abre el canal de avisos en tiempo real de cambios hechos en otros dispositivos: llama a `poke` con cada uno.
 *
 * Cada canal lleva un nombre propio. `supabase.channel(nombre)` devuelve el canal que ya existe con ese nombre, y
 * `removeChannel` no lo quita de la lista hasta que termina de darse de baja: si el efecto que abre el canal se
 * repetía enseguida (al arrancar, con la primera sincronización), recibía el canal anterior ya suscrito y `.on()`
 * lanzaba «cannot add postgres_changes callbacks … after subscribe()», que cerraba la app.
 */
export function openRealtime(supabase: SupabaseClient, userId: string, poke: () => void): RealtimeChannel {
  const own = (['categories', 'merchants', 'events', 'expenses'] as const).reduce(
    (ch, table) => ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `owner_id=eq.${userId}` }, poke),
    supabase.channel(`gastos-${userId}-${++seq}`),
  );
  return (
    own
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${userId}` }, poke)
      // Fase 2: cambios de otros miembros en eventos y gastos compartidos, y en los grupos.
      // Sin filtro: RLS decide qué avisos llegan (solo los de tus grupos).
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, poke)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, poke)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'groups' }, poke)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members' }, poke)
      .subscribe()
  );
}
