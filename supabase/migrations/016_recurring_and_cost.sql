-- مصروفات متكررة (إيجار، مرتبات...) بتتسجل لوحدها كل شهر + تكلفة الخامات على كل طلب. لصاحب المعمل بس.

create table if not exists public.recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  category text not null check (category in ('materials', 'salaries', 'rent', 'utilities', 'equipment', 'other')),
  amount numeric(10,2) not null check (amount > 0),
  day_of_month int not null default 1 check (day_of_month between 1 and 28),
  note text,
  -- أول شهر يتسجل فيه (YYYY-MM) وآخر شهر اتسجل فعلاً
  start_month text not null,
  last_applied_month text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.recurring_expenses enable row level security;

drop policy if exists recurring_expenses_owner on public.recurring_expenses;
create policy recurring_expenses_owner on public.recurring_expenses for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

-- المصروف اللي اتسجل تلقائي بيعرف هو جاي من أنهي بند متكرر وعن أنهي شهر (عشان ما يتكررش مرتين)
alter table public.expenses add column if not exists recurring_id uuid references public.recurring_expenses(id) on delete set null;
alter table public.expenses add column if not exists recurring_month text;
create unique index if not exists expenses_recurring_unique on public.expenses (recurring_id, recurring_month);

-- تكلفة الخامات على الطلب
alter table public.orders add column if not exists cost numeric(10,2) not null default 0 check (cost >= 0);
