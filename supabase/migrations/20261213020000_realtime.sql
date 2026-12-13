-- Avisos en tiempo real: cuando otro dispositivo sube un cambio, la app recibe
-- un aviso y sincroniza al momento. Los avisos respetan RLS y el contenido
-- sigue cifrado; la app solo los usa como señal para sincronizar.
alter publication supabase_realtime add table
  public.categories,
  public.merchants,
  public.events,
  public.expenses,
  public.profiles;
