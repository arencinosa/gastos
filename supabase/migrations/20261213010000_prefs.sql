-- Preferencias de la app que se sincronizan entre dispositivos (por ahora, qué
-- datos muestra la lista de gastos). Se guardan cifradas como el resto.
alter table public.profiles
  add column prefs text,
  add column prefs_updated_at timestamptz;
