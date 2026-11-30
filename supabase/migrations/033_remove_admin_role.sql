-- إلغاء دور admin جوه المعمل: فيه دورين بس، owner (صاحب المعمل) وtechnician (الفني).
-- لازم 031 و032 يكونوا اتنفذوا قبله، وخد backup قبل ما تشغّله (supabase/checks/000_preflight.sql).
--
--  - أي مستخدم admin حاليًا بيتحوّل technician (يفقد وصوله للموبايلات والفلوس).
--  - قيد الدور بقى owner | technician.
--  - is_owner() بترجع صح لصاحب المعمل بس (كانت بترجع صح للأدمن كمان).
--  - is_lab_owner() بتاعة 032 اتشالت. سياسات profiles والـ trigger بقوا يستخدموا is_owner().
--  - Super admin بتاع المنصة كلها مش هنا. ده في 035 (platform_admins) وبعيد عن المعامل.
--  - الفحص: supabase/checks/033_remove_admin_role.sql

begin;

update public.profiles set role = 'technician' where role = 'admin';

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

alter table public.profiles
  add constraint profiles_role_check check (role in ('owner', 'technician'));

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.lab_role() = 'owner'
$$;

-- profiles: السياسات والـ trigger بقوا بـ is_owner() بدل is_lab_owner()
drop policy if exists profiles_update_owner on public.profiles;
drop policy if exists profiles_delete_owner on public.profiles;

create policy profiles_update_owner on public.profiles for update to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

create policy profiles_delete_owner on public.profiles for delete to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner() and id <> auth.uid());

create or replace function public.profiles_lock_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- السيرفر (service role) وSQL editor مفيش لهم auth.uid()
  if auth.uid() is null then
    return new;
  end if;

  -- المستخدم ميغيّرش دوره أو حالته أو معمله بنفسه
  if auth.uid() = old.id then
    new.role := old.role;
    new.lab_id := old.lab_id;
    new.active := old.active;
    return new;
  end if;

  if not public.is_owner()
     and (new.role is distinct from old.role
          or new.active is distinct from old.active
          or new.lab_id is distinct from old.lab_id) then
    raise exception 'تغيير الدور أو الحالة لصاحب المعمل بس';
  end if;

  return new;
end;
$$;

drop function if exists public.is_lab_owner();

commit;

notify pgrst, 'reload schema';
