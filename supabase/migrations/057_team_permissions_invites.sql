-- الفريق: صلاحيات لكل فني + دعوة بلينك.
-- لازم 039 و047 يكونوا اتنفذوا قبله.
--
--  1) صلاحيات الفني (profiles): يسجّل طلبات، يغيّر الحالة، يشوف كل الطلبات ولا المسندة له بس.
--     الافتراضي = نفس السلوك القديم (كله مسموح). المالك مالوش قيود.
--     بتتفرض هنا في الداتابيز (triggers + RLS)، مش في الواجهة بس.
--  2) الفني ما يقدرش يغيّر صلاحياته بنفسه (profiles_lock_role).
--  3) team_members() بترجّع الصلاحيات للوحة الفريق.
--  4) team_invites: لينك دعوة لمرة واحدة، صالح 7 أيام. كل الكتابة من السيرفر (service role).
--  (فك إسناد طلبات الفني اللي اتوقف أو اتمسح بيحصل من التطبيق بالـ service role.)
begin;

-- 1) الصلاحيات
alter table public.profiles add column if not exists can_create_orders boolean not null default true;
alter table public.profiles add column if not exists can_change_status boolean not null default true;
alter table public.profiles add column if not exists sees_all_orders boolean not null default true;

-- صلاحية المستخدم الحالي. المالك دايمًا true. service role / SQL Editor (مفيش auth.uid) بيعدّوا.
create or replace function public.my_perm(p_perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when auth.uid() is null then true
    when public.is_owner() then true
    else coalesce((
      select case p_perm
               when 'create_orders' then p.can_create_orders
               when 'change_status' then p.can_change_status
               when 'all_orders' then p.sees_all_orders
               else false
             end
        from public.profiles p
       where p.id = auth.uid()
    ), false)
  end
$$;

revoke all on function public.my_perm(text) from public, anon;
grant execute on function public.my_perm(text) to authenticated;

-- الفني اللي مش شايف كل الطلبات: بيشوف المسندة له بس
drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders for select to authenticated
  using (lab_id = public.current_lab_id() and (public.my_perm('all_orders') or assigned_to = auth.uid()));

create or replace function public.orders_perm_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' and not public.my_perm('create_orders') then
    raise exception 'perm_create_orders';
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status and not public.my_perm('change_status') then
    raise exception 'perm_change_status';
  end if;
  return new;
end
$$;

drop trigger if exists orders_perm_guard on public.orders;
create trigger orders_perm_guard
  before insert or update of status on public.orders
  for each row execute function public.orders_perm_guard();

-- 2) الدور والحالة والصلاحيات: من السيرفر بس
create or replace function public.profiles_lock_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.role is distinct from old.role
     or new.lab_id is distinct from old.lab_id
     or new.active is distinct from old.active
     or new.archived_at is distinct from old.archived_at
     or new.email is distinct from old.email
     or new.can_create_orders is distinct from old.can_create_orders
     or new.can_change_status is distinct from old.can_change_status
     or new.sees_all_orders is distinct from old.sees_all_orders then
    raise exception 'team_changes_server_only';
  end if;

  return new;
end;
$$;

-- 3) لوحة الفريق بالصلاحيات (نوع الرجوع اتغيّر، فلازم drop)
drop function if exists public.team_members();
create function public.team_members()
returns table (
  id uuid,
  full_name text,
  email text,
  role text,
  active boolean,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  can_create_orders boolean,
  can_change_status boolean,
  sees_all_orders boolean
)
language sql
stable
security definer
set search_path = public, auth
as $$
  select p.id, p.full_name, p.email, p.role, p.active, p.created_at, u.last_sign_in_at,
         p.can_create_orders, p.can_change_status, p.sees_all_orders
    from public.profiles p
    left join auth.users u on u.id = p.id
   where public.is_owner()
     and p.lab_id = public.current_lab_id()
     and p.archived_at is null
   order by (p.role = 'owner') desc, p.created_at
$$;

revoke all on function public.team_members() from public, anon;
grant execute on function public.team_members() to authenticated;

-- 4) الدعوات
create table if not exists public.team_invites (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  token text not null unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  -- من غير FK: الدعوة بتتحجز قبل ما صف profiles يتعمل
  used_by uuid,
  revoked_at timestamptz
);

create index if not exists team_invites_lab_idx on public.team_invites (lab_id, created_at desc);

alter table public.team_invites enable row level security;

-- المالك بيشوف دعوات معمله بس. مفيش insert/update/delete من الـ API.
drop policy if exists team_invites_select on public.team_invites;
create policy team_invites_select on public.team_invites for select to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner());

commit;

notify pgrst, 'reload schema';
