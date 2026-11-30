-- أدمن المنصة: platform_admins، audit_log، إيقاف المعامل، وإحصائيات أرقام بس.
-- لازم 034 يكون اتنفذ قبله. الفحص: supabase/checks/035_platform_admin.sql
--
-- مين أدمن المنصة؟ جدول platform_admins (user_id) بس. مفيش أي policy عليه ولا صلاحية لـ anon/authenticated،
-- يعني محدش يضيف نفسه من التطبيق. الإضافة بإيدك من SQL Editor:
--   insert into public.platform_admins (user_id) select id from auth.users where lower(email) = 'someone@example.com';
-- الـ migration بيضيف fadykhayrat@gmail.com لو حسابه موجود.

begin;

-- 1) الأدمنز
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;

insert into public.platform_admins (user_id)
select id from auth.users where lower(email) = 'fadykhayrat@gmail.com'
on conflict do nothing;

-- بيرجّع true لو اللي بيسأل أدمن. security definer عشان الجدول مقفول، وبيرجّع boolean بس.
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated, service_role;

-- 2) سجل المراجعة: بيتضاف بس (service role)، ومتعدّلش ومتتمسحش
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  actor_email text,
  action text not null,
  lab_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_created_idx on public.audit_log (created_at desc);
create index if not exists audit_log_lab_idx on public.audit_log (lab_id, created_at desc);

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;

create or replace function public.audit_log_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_log append-only';
end;
$$;

drop trigger if exists audit_log_no_change on public.audit_log;
create trigger audit_log_no_change
  before update or delete on public.audit_log
  for each row execute function public.audit_log_immutable();

drop trigger if exists audit_log_no_truncate on public.audit_log;
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.audit_log_immutable();

-- 3) إيقاف المعمل
alter table public.labs add column if not exists suspended_at timestamptz;
alter table public.labs add column if not exists suspended_reason text;

-- صاحب المعمل ما يقدرش يغيّر الباقة ولا يفكّ الإيقاف
create or replace function public.labs_guard_plan()
returns trigger
language plpgsql
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.plan := 'trial';
    new.plan_expires_at := null;
    new.plan_started_at := null;
    new.plan_cancel_requested_at := null;
    new.suspended_at := null;
    new.suspended_reason := null;
  elsif new.plan is distinct from old.plan
     or new.plan_expires_at is distinct from old.plan_expires_at
     or new.plan_started_at is distinct from old.plan_started_at then
    raise exception 'تغيير الباقة من الإدارة بس';
  elsif new.suspended_at is distinct from old.suspended_at
     or new.suspended_reason is distinct from old.suspended_reason then
    raise exception 'إيقاف المعمل وتفعيله من الإدارة بس';
  end if;
  return new;
end;
$$;

-- المعمل الموقوف ما يضيفش طلبات من أي طريق (التطبيق أو لينك الدكتور أو أي عميل تاني)
create or replace function public.orders_block_suspended()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;
  if exists (select 1 from public.labs where id = new.lab_id and suspended_at is not null) then
    raise exception 'lab_suspended';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_block_suspended on public.orders;
create trigger orders_block_suspended
  before insert on public.orders
  for each row execute function public.orders_block_suspended();

-- 4) إحصائيات المعامل: أرقام وتواريخ بس. مفيش أسماء مرضى ولا أسعار.
-- مقفولة على service_role (السيرفر بعد ما يتأكد إنه أدمن).
create or replace function public.platform_lab_stats()
returns table (
  lab_id uuid,
  orders_cycle bigint,
  orders_total bigint,
  active_users bigint,
  last_order_at timestamptz,
  last_sign_in_at timestamptz
)
language sql
stable
security definer
set search_path = public, auth
as $$
  with cyc as (
    select
      l.id,
      ((l.created_at at time zone 'Africa/Cairo')::date
        + (greatest(0, (now() at time zone 'Africa/Cairo')::date - (l.created_at at time zone 'Africa/Cairo')::date) / 30) * 30) as start_on
    from public.labs l
  )
  select
    l.id,
    (select count(*) from public.orders o
      where o.lab_id = l.id and o.received_on >= c.start_on and o.received_on < c.start_on + 30),
    (select count(*) from public.orders o where o.lab_id = l.id),
    (select count(*) from public.profiles p where p.lab_id = l.id and p.active),
    (select max(o.created_at) from public.orders o where o.lab_id = l.id),
    (select max(u.last_sign_in_at) from public.profiles p join auth.users u on u.id = p.id where p.lab_id = l.id)
  from public.labs l
  join cyc c on c.id = l.id
$$;

revoke all on function public.platform_lab_stats() from public, anon, authenticated;
grant execute on function public.platform_lab_stats() to service_role;

commit;

notify pgrst, 'reload schema';
