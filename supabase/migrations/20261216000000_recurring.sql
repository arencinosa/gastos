-- Gastos recurrentes (alquiler, suscripciones...): la regla y la plantilla del
-- gasto van cifradas en "payload", como el resto. Cada dispositivo crea los
-- gastos de cada periodo como gastos normales. Son personales: group_id existe
-- por uniformidad; el grupo en el que se comparte cada repetición va cifrado.

create table public.recurring (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  group_id uuid references public.groups (id) on delete cascade,
  payload text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index recurring_owner_sync_idx on public.recurring (owner_id, synced_at);

create trigger recurring_synced before insert or update on public.recurring
for each row execute function public.touch_synced_at();

alter table public.recurring enable row level security;

create policy recurring_select on public.recurring for select to authenticated
  using (owner_id = auth.uid());
create policy recurring_insert on public.recurring for insert to authenticated
  with check (owner_id = auth.uid() and group_id is null);
create policy recurring_update on public.recurring for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and group_id is null);
-- Sin DELETE: el borrado es lógico (deleted_at) para que se sincronice.

grant select, insert, update on public.recurring to authenticated;
