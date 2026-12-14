-- Objetivos de ahorro: como el resto de tablas sincronizables, en claro solo los
-- metadatos; el nombre, la meta, la fecha límite y los aportes van cifrados en
-- "payload". Son personales: group_id existe por uniformidad con las demás tablas.

create table public.savings_goals (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  group_id uuid references public.groups (id) on delete cascade,
  payload text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index savings_goals_owner_sync_idx on public.savings_goals (owner_id, synced_at);

create trigger savings_goals_synced before insert or update on public.savings_goals
for each row execute function public.touch_synced_at();

alter table public.savings_goals enable row level security;

create policy savings_goals_select on public.savings_goals for select to authenticated
  using (owner_id = auth.uid());
create policy savings_goals_insert on public.savings_goals for insert to authenticated
  with check (owner_id = auth.uid() and group_id is null);
create policy savings_goals_update on public.savings_goals for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and group_id is null);
-- Sin DELETE: el borrado es lógico (deleted_at) para que se sincronice.

grant select, insert, update on public.savings_goals to authenticated;
