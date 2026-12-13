-- Fase 2: gastos compartidos.
-- Grupos con invitación por código o enlace, sin que el servidor pueda leer nada:
--   * La clave de cada grupo es aleatoria y se crea en el dispositivo.
--   * Cada miembro guarda su copia de la clave cifrada con su propia clave de cuenta (group_keys).
--   * Una invitación guarda la clave del grupo cifrada con una clave derivada del código de
--     invitación. El servidor solo conoce un resumen (hash) del código para encontrarla.

-- ---------------------------------------------------------------------------
-- Invitaciones
-- ---------------------------------------------------------------------------
create table public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  -- resumen del código de invitación: permite buscarla sin conocer el código
  lookup text not null unique,
  -- clave del grupo cifrada con una clave derivada del código
  wrapped_group_key text not null,
  created_by uuid not null references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  revoked_at timestamptz
);
create index group_invites_group_idx on public.group_invites (group_id);

alter table public.group_invites enable row level security;
create policy group_invites_select on public.group_invites for select to authenticated
  using (public.is_group_member(group_id));
create policy group_invites_insert on public.group_invites for insert to authenticated
  with check (created_by = auth.uid() and public.is_group_member(group_id));
create policy group_invites_update on public.group_invites for update to authenticated
  using (public.is_group_member(group_id)) with check (public.is_group_member(group_id));
grant select, insert, update on public.group_invites to authenticated;

-- Aceptar una invitación: entra en el grupo y devuelve la clave cifrada.
create or replace function public.accept_group_invite(p_lookup text)
returns table (group_id uuid, wrapped_group_key text)
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.group_invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  select * into inv from public.group_invites i
  where i.lookup = p_lookup and i.revoked_at is null and i.expires_at > now();
  if not found then
    raise exception 'invalid_invite';
  end if;
  if exists (select 1 from public.groups g where g.id = inv.group_id and g.deleted_at is not null) then
    raise exception 'invalid_invite';
  end if;
  insert into public.group_members (group_id, user_id, role)
  values (inv.group_id, auth.uid(), 'member')
  on conflict do nothing;
  return query select inv.group_id, inv.wrapped_group_key;
end;
$$;
grant execute on function public.accept_group_invite(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Miembros: salir de un grupo (ya permitido) o que el propietario quite a alguien
-- ---------------------------------------------------------------------------
create or replace function public.is_group_owner(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = gid and user_id = auth.uid() and role = 'owner'
  );
$$;

drop policy if exists group_members_delete on public.group_members;
create policy group_members_delete on public.group_members for delete to authenticated
  using (user_id = auth.uid() or public.is_group_owner(group_id));

-- Al salir de un grupo también se borra la copia de su clave.
create policy group_keys_delete on public.group_keys for delete to authenticated
  using (user_id = auth.uid() or public.is_group_owner(group_id));
grant delete on public.group_keys to authenticated;

-- ---------------------------------------------------------------------------
-- Fotos de grupo: photos/g/<group_id>/<photo_id>, cifradas con la clave del grupo
-- ---------------------------------------------------------------------------
create or replace function public.is_group_member_text(gid text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id::text = gid and user_id = auth.uid()
  );
$$;

create policy photos_group_select on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = 'g'
         and public.is_group_member_text((storage.foldername(name))[2]));
create policy photos_group_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = 'g'
              and public.is_group_member_text((storage.foldername(name))[2]));
create policy photos_group_update on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = 'g'
         and public.is_group_member_text((storage.foldername(name))[2]))
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = 'g'
              and public.is_group_member_text((storage.foldername(name))[2]));
create policy photos_group_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = 'g'
         and public.is_group_member_text((storage.foldername(name))[2]));

-- ---------------------------------------------------------------------------
-- Avisos en tiempo real de cambios en los grupos (altas, bajas, nombre)
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.groups, public.group_members;
