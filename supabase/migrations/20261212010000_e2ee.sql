-- Cifrado de extremo a extremo.
-- El contenido de cada registro (importes, comercios, lugares, notas, nombres de
-- viajes y categorías...) se cifra en el dispositivo y se guarda en "payload".
-- En claro quedan solo los metadatos necesarios para sincronizar y aplicar
-- permisos: id, propietario, grupo y marcas de tiempo.
--
-- ATENCIÓN: borra los datos existentes de estas tablas, que estaban sin cifrar.
-- Ejecutar antes de empezar a usar la app con datos reales.

-- ---------------------------------------------------------------------------
-- Claves de cada usuario (todas cifradas salvo la pública)
-- ---------------------------------------------------------------------------
create table public.user_keys (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  kdf jsonb not null,
  wrapped_master_key text not null,
  recovery_wrapped_master_key text not null,
  public_key text not null,
  wrapped_private_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.user_keys enable row level security;
create policy user_keys_select on public.user_keys for select to authenticated using (user_id = auth.uid());
create policy user_keys_insert on public.user_keys for insert to authenticated with check (user_id = auth.uid());
create policy user_keys_update on public.user_keys for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.user_keys to authenticated;

-- Clave pública de los compañeros de grupo, para compartir claves (fase 2).
create or replace function public.group_member_public_keys(gid uuid)
returns table (user_id uuid, public_key text)
language sql
stable
security definer
set search_path = public
as $$
  select k.user_id, k.public_key
  from public.user_keys k
  join public.group_members m on m.user_id = k.user_id
  where m.group_id = gid and public.is_group_member(gid);
$$;
grant execute on function public.group_member_public_keys(uuid) to authenticated;

-- Clave de cada grupo, cifrada para cada miembro con su clave pública (fase 2).
create table public.group_keys (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  wrapped_group_key text not null,
  created_by uuid not null references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.group_keys enable row level security;
create policy group_keys_select on public.group_keys for select to authenticated using (user_id = auth.uid());
create policy group_keys_insert on public.group_keys for insert to authenticated
  with check (created_by = auth.uid() and public.is_group_member(group_id));
grant select, insert on public.group_keys to authenticated;

-- ---------------------------------------------------------------------------
-- Tablas de datos: solo metadatos y contenido cifrado
-- ---------------------------------------------------------------------------
truncate public.expenses, public.events, public.merchants, public.categories;

alter table public.expenses
  drop column paid_by,
  drop column event_id,
  drop column category_id,
  drop column merchant_id,
  drop column amount,
  drop column currency,
  drop column base_currency,
  drop column fx_rate,
  drop column amount_base,
  drop column spent_at,
  drop column country_code,
  drop column country,
  drop column region,
  drop column city,
  drop column latitude,
  drop column longitude,
  drop column note,
  drop column source,
  add column payload text not null;

alter table public.events
  drop column name,
  drop column start_date,
  drop column end_date,
  drop column base_currency,
  drop column note,
  add column payload text not null;

alter table public.merchants
  drop column name,
  drop column normalized_name,
  drop column default_category_id,
  add column payload text not null;

alter table public.categories
  drop column name,
  drop column icon,
  drop column color,
  drop column sort_order,
  drop column archived,
  add column payload text not null;

-- El nombre del grupo también es privado.
truncate public.groups cascade;
alter table public.groups
  drop column name,
  drop column base_currency,
  add column payload text not null;

-- El servidor ya no puede crear las categorías por defecto (las crea la app
-- cifradas); al darse de alta solo se crea el perfil.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict do nothing;
  return new;
end;
$$;
