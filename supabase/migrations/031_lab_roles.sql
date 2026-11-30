-- أدوار المعمل: المالك، والأدمن، والفني.
-- الفني يفضل يقرأ الطلبات، وكتابة الدكاترة والأسعار للمالك والأدمن بس.
-- شغّل الملف ده بعد 028.

begin;

alter table public.profiles add column if not exists invited_at timestamptz;
alter table public.profiles add column if not exists joined_at timestamptz;

do $$
declare
  r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid
     and att.attnum = any (con.conkey)
    where con.conrelid = 'public.profiles'::regclass
      and con.contype = 'c'
      and att.attname = 'role'
  loop
    execute format('alter table public.profiles drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role in ('owner', 'admin', 'technician'));

create or replace function public.lab_role(p_lab uuid default null)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
    from public.profiles
   where id = auth.uid()
     and active
     and (p_lab is null or lab_id = p_lab)
   limit 1
$$;

revoke all on function public.lab_role(uuid) from public, anon;
grant execute on function public.lab_role(uuid) to authenticated;

-- المالك والأدمن يشوفوا الفلوس. الفني لأ. السياسات القديمة اللي بتستخدم is_owner تفضل صح.
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.lab_role() in ('owner', 'admin')
$$;

-- المستخدم ما يغيّرش دوره أو معمله بنفسه.
create or replace function public.profiles_lock_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() = old.id then
    new.role := old.role;
    new.lab_id := old.lab_id;
    new.active := old.active;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_lock_role on public.profiles;
create trigger profiles_lock_role
  before update on public.profiles
  for each row execute function public.profiles_lock_role();

-- الدكاترة: الكل يقرأ، والكتابة للمالك والأدمن.
drop policy if exists doctors_all on public.doctors;
drop policy if exists doctors_select on public.doctors;
drop policy if exists doctors_insert on public.doctors;
drop policy if exists doctors_update on public.doctors;
drop policy if exists doctors_delete on public.doctors;

create policy doctors_select on public.doctors for select to authenticated
  using (lab_id = public.current_lab_id());

create policy doctors_insert on public.doctors for insert to authenticated
  with check (lab_id = public.current_lab_id() and public.is_owner());

create policy doctors_update on public.doctors for update to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

create policy doctors_delete on public.doctors for delete to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner());

-- قراءة آمنة: الفني يشوف الاسم والرقم بس. المالك والأدمن يشوفوا الباقي.
-- security_invoker = false عشان الـ view تقرا الجدول حتى لو اتسحب select المباشر بعدين.
create or replace view public.doctors_directory
with (security_invoker = false) as
select
  d.id,
  d.lab_id,
  d.number,
  d.name,
  case when public.lab_role() in ('owner', 'admin') then d.clinic else null end as clinic,
  case when public.lab_role() in ('owner', 'admin') then d.phone else null end as phone,
  case when public.lab_role() in ('owner', 'admin') then d.delivery_address else null end as delivery_address,
  case when public.lab_role() in ('owner', 'admin') then d.note else null end as note,
  case when public.lab_role() in ('owner', 'admin') then d.portal_token else null end as portal_token,
  d.created_at
from public.doctors d
where d.lab_id = public.current_lab_id();

revoke all on public.doctors_directory from public, anon;
grant select on public.doctors_directory to authenticated;

commit;
