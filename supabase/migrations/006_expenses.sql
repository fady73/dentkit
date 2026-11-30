-- مصروفات المعمل (خامات، مرتبات، إيجار...) لحساب الربح الحقيقي. لصاحب المعمل بس.
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  category text not null check (category in ('materials', 'salaries', 'rent', 'utilities', 'equipment', 'other')),
  amount numeric(10,2) not null check (amount > 0),
  spent_on date not null default ((now() at time zone 'Africa/Cairo')::date),
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists expenses_lab_date_idx on public.expenses (lab_id, spent_on);

alter table public.expenses enable row level security;

drop policy if exists expenses_owner on public.expenses;
create policy expenses_owner on public.expenses for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());
