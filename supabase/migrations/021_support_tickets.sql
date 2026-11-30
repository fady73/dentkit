-- تذاكر الدعم: صاحب المعمل بيفتح تذكرة ويرد عليها، والأدمن بيرد من لوحة الأدمن (بالـ service role).
-- لازم migration 020 يكون اتنفذ قبله (ولو 001 فيه is_owner و current_lab_id).

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  subject text not null check (char_length(subject) between 1 and 120),
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_tickets_lab_idx on public.support_tickets (lab_id, updated_at desc);
create index if not exists support_tickets_status_idx on public.support_tickets (status, updated_at desc);

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_role text not null check (author_role in ('owner', 'admin')),
  author_name text not null,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists support_messages_ticket_idx on public.support_messages (ticket_id, created_at);

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;

-- صاحب المعمل بس يشوف ويفتح ويحذف تذاكر معمله
drop policy if exists support_tickets_owner on public.support_tickets;
create policy support_tickets_owner on public.support_tickets
  for all
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

-- الرسايل: صاحب المعمل يقرأ ويكتب رسايله بس (الأدمن بيكتب بالـ service role)
drop policy if exists support_messages_owner on public.support_messages;
create policy support_messages_owner on public.support_messages
  for all
  using (
    public.is_owner() and exists (
      select 1 from public.support_tickets t
      where t.id = support_messages.ticket_id and t.lab_id = public.current_lab_id()
    )
  )
  with check (
    public.is_owner() and author_role = 'owner' and exists (
      select 1 from public.support_tickets t
      where t.id = support_messages.ticket_id and t.lab_id = public.current_lab_id()
    )
  );
