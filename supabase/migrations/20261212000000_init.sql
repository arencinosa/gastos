-- Gastos: esquema inicial (fase 1).
-- Pensado desde el inicio para varios usuarios, grupos (fase 2) y varias monedas.
-- Todas las tablas sincronizables comparten:
--   id uuid generado en el cliente (permite crear registros sin conexión),
--   updated_at  hora de la última edición en el cliente (resuelve conflictos),
--   synced_at   hora en que el servidor recibió el cambio (cursor de descarga),
--   deleted_at  borrado lógico, para que el borrado también se sincronice.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Perfiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  base_currency char(3) not null default 'CAD' check (base_currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Grupos (se usan a partir de la fase 2: familia, viaje con amigos...)
-- ---------------------------------------------------------------------------
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  base_currency char(3) not null default 'CAD' check (base_currency ~ '^[A-Z]{3}$'),
  created_by uuid not null references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

-- ¿Pertenece el usuario actual al grupo? security definer evita recursión en RLS.
create or replace function public.is_group_member(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = gid and user_id = auth.uid()
  );
$$;

-- Al crear un grupo, su creador entra como propietario.
create or replace function public.add_group_creator()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.group_members (group_id, user_id, role)
  values (new.id, new.created_by, 'owner')
  on conflict do nothing;
  return new;
end;
$$;

create trigger groups_add_creator
after insert on public.groups
for each row execute function public.add_group_creator();

-- ---------------------------------------------------------------------------
-- Tablas sincronizables
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  group_id uuid references public.groups (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  icon text,
  color text,
  sort_order int not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.merchants (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  group_id uuid references public.groups (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  -- nombre normalizado (minúsculas, sin acentos ni números de tienda) para agrupar
  normalized_name text not null,
  default_category_id uuid references public.categories (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.events (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  group_id uuid references public.groups (id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  start_date date not null,
  end_date date not null,
  base_currency char(3) check (base_currency ~ '^[A-Z]{3}$'),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (end_date >= start_date)
);

create table public.expenses (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  group_id uuid references public.groups (id) on delete set null,
  -- quién pagó (fase 2); por defecto el propietario
  paid_by uuid references auth.users (id) on delete set null default auth.uid(),
  -- asignación explícita: puede estar fuera de las fechas del evento
  -- (reservas previas, pagos posteriores)
  event_id uuid references public.events (id) on delete set null,
  category_id uuid references public.categories (id) on delete set null,
  merchant_id uuid references public.merchants (id) on delete set null,
  amount numeric(14, 2) not null check (amount <> 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  -- conversión a la moneda principal con el tipo de cambio de la fecha del gasto
  base_currency char(3) not null check (base_currency ~ '^[A-Z]{3}$'),
  fx_rate numeric(18, 8),
  amount_base numeric(14, 2),
  spent_at timestamptz not null,
  country_code char(2),
  country text,
  region text,
  city text,
  latitude double precision,
  longitude double precision,
  note text,
  -- origen del gasto: manual ahora; recibo, correo o banco en fases 4 y 5
  source text not null default 'manual' check (source in ('manual', 'receipt', 'email', 'bank', 'import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index categories_owner_sync_idx on public.categories (owner_id, synced_at);
create index merchants_owner_sync_idx on public.merchants (owner_id, synced_at);
create index merchants_normalized_idx on public.merchants (owner_id, normalized_name);
create index events_owner_sync_idx on public.events (owner_id, synced_at);
create index expenses_owner_sync_idx on public.expenses (owner_id, synced_at);
create index expenses_owner_spent_idx on public.expenses (owner_id, spent_at);
create index expenses_event_idx on public.expenses (event_id);
create index expenses_group_idx on public.expenses (group_id) where group_id is not null;
create index categories_group_idx on public.categories (group_id) where group_id is not null;
create index merchants_group_idx on public.merchants (group_id) where group_id is not null;
create index events_group_idx on public.events (group_id) where group_id is not null;

-- El servidor marca la hora de recepción de cada cambio.
create or replace function public.touch_synced_at()
returns trigger
language plpgsql
as $$
begin
  new.synced_at := clock_timestamp();
  return new;
end;
$$;

create trigger groups_synced before insert or update on public.groups
for each row execute function public.touch_synced_at();
create trigger categories_synced before insert or update on public.categories
for each row execute function public.touch_synced_at();
create trigger merchants_synced before insert or update on public.merchants
for each row execute function public.touch_synced_at();
create trigger events_synced before insert or update on public.events
for each row execute function public.touch_synced_at();
create trigger expenses_synced before insert or update on public.expenses
for each row execute function public.touch_synced_at();

-- ---------------------------------------------------------------------------
-- Alta de usuario: perfil y categorías por defecto
-- ---------------------------------------------------------------------------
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

  insert into public.categories (id, owner_id, name, icon, color, sort_order)
  values
    (gen_random_uuid(), new.id, 'Comida', '🍽️', '#E4572E', 0),
    (gen_random_uuid(), new.id, 'Supermercado', '🛒', '#F3A712', 1),
    (gen_random_uuid(), new.id, 'Transporte', '🚌', '#29335C', 2),
    (gen_random_uuid(), new.id, 'Alojamiento', '🏨', '#669BBC', 3),
    (gen_random_uuid(), new.id, 'Entretenimiento', '🎭', '#A23B72', 4),
    (gen_random_uuid(), new.id, 'Compras', '🛍️', '#2E86AB', 5),
    (gen_random_uuid(), new.id, 'Salud', '💊', '#3BB273', 6),
    (gen_random_uuid(), new.id, 'Otros', '📦', '#7D7D7D', 7);
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Seguridad a nivel de fila
-- Cada usuario ve lo suyo y lo de los grupos a los que pertenece.
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.categories enable row level security;
alter table public.merchants enable row level security;
alter table public.events enable row level security;
alter table public.expenses enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1 from public.group_members me
      join public.group_members other on other.group_id = me.group_id
      where me.user_id = auth.uid() and other.user_id = profiles.id
    )
  );
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy groups_select on public.groups for select to authenticated
  using (created_by = auth.uid() or public.is_group_member(id));
create policy groups_insert on public.groups for insert to authenticated
  with check (created_by = auth.uid());
create policy groups_update on public.groups for update to authenticated
  using (public.is_group_member(id)) with check (public.is_group_member(id));

create policy group_members_select on public.group_members for select to authenticated
  using (user_id = auth.uid() or public.is_group_member(group_id));
-- Las invitaciones llegan en la fase 2; por ahora solo se puede salir de un grupo.
create policy group_members_delete on public.group_members for delete to authenticated
  using (user_id = auth.uid());

-- Políticas comunes para las tablas sincronizables.
do $$
declare
  t text;
begin
  foreach t in array array['categories', 'merchants', 'events', 'expenses'] loop
    execute format($f$
      create policy %1$s_select on public.%1$I for select to authenticated
        using (owner_id = auth.uid() or (group_id is not null and public.is_group_member(group_id)));
      create policy %1$s_insert on public.%1$I for insert to authenticated
        with check (owner_id = auth.uid() and (group_id is null or public.is_group_member(group_id)));
      create policy %1$s_update on public.%1$I for update to authenticated
        using (owner_id = auth.uid() or (group_id is not null and public.is_group_member(group_id)))
        with check (owner_id = auth.uid() or (group_id is not null and public.is_group_member(group_id)));
    $f$, t);
  end loop;
end;
$$;
-- No hay políticas de DELETE: el borrado es lógico (deleted_at) para que se sincronice.

grant usage on schema public to authenticated;
grant select, insert, update on public.categories, public.merchants, public.events, public.expenses to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.groups to authenticated;
grant select, delete on public.group_members to authenticated;
