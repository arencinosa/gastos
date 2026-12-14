-- Fase 5: cuentas bancarias y tarjetas, y reglas de categorización.
-- Igual que el resto de tablas sincronizables: en claro solo los metadatos;
-- el banco, el nombre de la cuenta, los patrones y las categorías van cifrados
-- en "payload". Los movimientos importados se guardan como gastos normales.
-- Son personales: group_id existe por uniformidad con las demás tablas.

create table public.bank_accounts (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  group_id uuid references public.groups (id) on delete cascade,
  payload text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.bank_rules (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  group_id uuid references public.groups (id) on delete cascade,
  payload text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index bank_accounts_owner_sync_idx on public.bank_accounts (owner_id, synced_at);
create index bank_rules_owner_sync_idx on public.bank_rules (owner_id, synced_at);

create trigger bank_accounts_synced before insert or update on public.bank_accounts
for each row execute function public.touch_synced_at();
create trigger bank_rules_synced before insert or update on public.bank_rules
for each row execute function public.touch_synced_at();

alter table public.bank_accounts enable row level security;
alter table public.bank_rules enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['bank_accounts', 'bank_rules'] loop
    execute format($f$
      create policy %1$s_select on public.%1$I for select to authenticated
        using (owner_id = auth.uid());
      create policy %1$s_insert on public.%1$I for insert to authenticated
        with check (owner_id = auth.uid() and group_id is null);
      create policy %1$s_update on public.%1$I for update to authenticated
        using (owner_id = auth.uid()) with check (owner_id = auth.uid() and group_id is null);
    $f$, t);
  end loop;
end;
$$;
-- Sin DELETE: el borrado es lógico (deleted_at) para que se sincronice.

grant select, insert, update on public.bank_accounts, public.bank_rules to authenticated;

-- Sin avisos en tiempo real: cambian poco y se sincronizan con el resto cada pocos minutos.
