-- Informes mensuales ya enviados por correo (función send-report): uno por
-- usuario y mes, aunque lo pidan varios dispositivos. No guarda el contenido.
create table public.report_emails (
  user_id uuid not null references auth.users (id) on delete cascade,
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  sent_at timestamptz not null default now(),
  primary key (user_id, month)
);

-- solo la función (service_role) escribe; cada usuario puede ver los suyos
alter table public.report_emails enable row level security;
create policy "report_emails: ver los propios" on public.report_emails
  for select using (auth.uid() = user_id);
