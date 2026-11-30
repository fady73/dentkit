-- ربط جوجل درايف لكل معمل. التوكن متشفّر ومفيش سياسة قراءة للمستخدم؛ السيرفر بس اللي يوصل له.
create table if not exists public.lab_drive (
  lab_id uuid primary key references public.labs(id) on delete cascade,
  email text,
  folder_id text not null,
  refresh_token text not null,
  connected_at timestamptz not null default now()
);

alter table public.lab_drive enable row level security;
