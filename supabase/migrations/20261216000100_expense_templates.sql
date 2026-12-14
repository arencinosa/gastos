-- Plantillas de gastos que se repiten (café, metro, alquiler...). Igual que el
-- resto de tablas sincronizables: en claro solo los metadatos; el nombre, el
-- importe, la categoría y el reparto van cifrados en "payload". Son personales:
-- group_id existe por uniformidad y siempre es null (el grupo con el que se
-- comparte el gasto va dentro del payload).

create table public.expense_templates (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  group_id uuid references public.groups (id) on delete cascade,
  payload text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index expense_templates_owner_sync_idx on public.expense_templates (owner_id, synced_at);

create trigger expense_templates_synced before insert or update on public.expense_templates
for each row execute function public.touch_synced_at();

alter table public.expense_templates enable row level security;

create policy expense_templates_select on public.expense_templates for select to authenticated
  using (owner_id = auth.uid());
create policy expense_templates_insert on public.expense_templates for insert to authenticated
  with check (owner_id = auth.uid() and group_id is null);
create policy expense_templates_update on public.expense_templates for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and group_id is null);
-- Sin DELETE: el borrado es lógico (deleted_at) para que se sincronice.

grant select, insert, update on public.expense_templates to authenticated;
