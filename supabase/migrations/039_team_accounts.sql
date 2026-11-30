-- حسابات الفريق: المالك بيعمل حساب الفني بنفسه (إيميل وباسورد) من السيرفر.
-- لازم 033 و034 و035 يكونوا اتنفذوا قبله. الفحص: supabase/checks/039_team_accounts.sql
--
-- بيعمل إيه:
--  1) profiles.archived_at: الفني اللي ليه سجلات بيتأرشف بدل ما يتمسح (اسمه بيفضل على السجلات القديمة).
--  2) تثبيت الدور والحالة والمعمل والإيميل في الداتابيز: أي مستخدم بجلسة (حتى المالك) ما يقدرش يغيّرهم
--     من الـ API. كل ده بيحصل من السيرفر بالـ service role (إضافة، إيقاف، تفعيل، مسح، نقل ملكية).
--  3) المالك ما يمسحش صف من profiles من الـ API.
--  4) team_members(): لوحة الفريق (للمالك بس، ومعمله بس) مع آخر دخول.
--  5) team_revoke_sessions(): فصل جلسات مستخدم فورًا (service_role بس).
--  6) platform_change_lab_owner(): نقل ملكية المعمل من /admin بس (service_role بس).
--  7) فهارس على audit_log لحدود المعدّل (rate limit).

begin;

alter table public.profiles add column if not exists archived_at timestamptz;

-- 2) الدور والحالة والمعمل والإيميل والأرشفة: من السيرفر بس (auth.uid() بيبقى null للـ service role وSQL editor)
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
     or new.email is distinct from old.email then
    raise exception 'team_changes_server_only';
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_lock_role on public.profiles;
create trigger profiles_lock_role
  before update on public.profiles
  for each row execute function public.profiles_lock_role();

-- 3) مفيش مسح من الـ API
drop policy if exists profiles_delete_owner on public.profiles;

-- 4) لوحة الفريق
create or replace function public.team_members()
returns table (
  id uuid,
  full_name text,
  email text,
  role text,
  active boolean,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language sql
stable
security definer
set search_path = public, auth
as $$
  select p.id, p.full_name, p.email, p.role, p.active, p.created_at, u.last_sign_in_at
    from public.profiles p
    left join auth.users u on u.id = p.id
   where public.is_owner()
     and p.lab_id = public.current_lab_id()
     and p.archived_at is null
   order by (p.role = 'owner') desc, p.created_at
$$;

revoke all on function public.team_members() from public, anon;
grant execute on function public.team_members() to authenticated;

-- 5) فصل الجلسات: refresh_tokens بتتمسح مع الجلسة (cascade)
create or replace function public.team_revoke_sessions(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  n integer;
begin
  delete from auth.sessions where user_id = p_user;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.team_revoke_sessions(uuid) from public, anon, authenticated;
grant execute on function public.team_revoke_sessions(uuid) to service_role;

-- 6) نقل الملكية: المعمل له مالك واحد. بيتم في transaction واحدة، ومن /admin بس.
create or replace function public.platform_change_lab_owner(p_lab uuid, p_new_owner uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext('lab_owner:' || p_lab::text));

  if not exists (
    select 1 from public.profiles
     where id = p_new_owner and lab_id = p_lab and active and archived_at is null
  ) then
    raise exception 'new_owner_invalid';
  end if;

  update public.profiles set role = 'technician'
   where lab_id = p_lab and role = 'owner' and id <> p_new_owner;

  update public.profiles set role = 'owner' where id = p_new_owner;
end;
$$;

revoke all on function public.platform_change_lab_owner(uuid, uuid) from public, anon, authenticated;
grant execute on function public.platform_change_lab_owner(uuid, uuid) to service_role;

-- 7) فهارس حدود المعدّل
create index if not exists audit_log_actor_action_idx on public.audit_log (actor_id, action, created_at desc);
create index if not exists audit_log_lab_action_idx on public.audit_log (lab_id, action, created_at desc);

commit;

notify pgrst, 'reload schema';
