-- Protecciones de los grupos.
--
-- 1. Un miembro puede editar las filas compartidas de otro (gastos, eventos…), pero no quedárselas: la política de
--    UPDATE solo mira que seas el dueño o miembro del grupo, así que un miembro podía ponerse como dueño
--    (owner_id) o sacar la fila del grupo (group_id) y el dueño dejaba de verla. Ahora owner_id no cambia nunca,
--    solo el dueño cambia group_id, y solo a un grupo del que es miembro (o a ninguno).
-- 2. Cada uno guarda solo su propia copia de la clave del grupo. Antes un miembro podía insertar una copia falsa
--    para otra persona antes de que entrara, y como la app no sobrescribe una copia existente, el grupo nunca le
--    aparecía.
-- 3. Cuando sale el último miembro, el grupo se da por borrado y sus invitaciones se anulan: antes se quedaba en el
--    servidor sin nadie y sus invitaciones seguían sirviendo para entrar.

create or replace function public.guard_group_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- las funciones del servidor (sin usuario) no se limitan
  if auth.uid() is null then
    return new;
  end if;
  if new.owner_id is distinct from old.owner_id then
    raise exception 'owner_id_immutable' using errcode = '42501';
  end if;
  if new.group_id is distinct from old.group_id then
    if old.owner_id is distinct from auth.uid() then
      raise exception 'only_owner_changes_group' using errcode = '42501';
    end if;
    if new.group_id is not null and not public.is_group_member(new.group_id) then
      raise exception 'not_group_member' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['categories', 'merchants', 'events', 'expenses'] loop
    execute format('drop trigger if exists %1$s_guard_group_row on public.%1$I', t);
    execute format(
      'create trigger %1$s_guard_group_row before update on public.%1$I for each row execute function public.guard_group_row()',
      t
    );
  end loop;
end;
$$;

drop policy if exists group_keys_insert on public.group_keys;
create policy group_keys_insert on public.group_keys for insert to authenticated
  with check (user_id = auth.uid() and created_by = auth.uid() and public.is_group_member(group_id));

create or replace function public.close_empty_group()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.group_members where group_id = old.group_id) then
    update public.groups set deleted_at = coalesce(deleted_at, now()) where id = old.group_id;
    update public.group_invites set revoked_at = now() where group_id = old.group_id and revoked_at is null;
  end if;
  return old;
end;
$$;

drop trigger if exists group_members_close_empty on public.group_members;
create trigger group_members_close_empty
after delete on public.group_members
for each row execute function public.close_empty_group();
