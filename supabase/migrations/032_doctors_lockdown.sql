-- قفل بيانات الدكاترة عن الفني، وحصر تغيير الأدوار على صاحب المعمل.
-- لازم 031 يكون اتنفذ قبله.
--
--  - doctors: القراءة للمالك والأدمن بس. الفني ميقدرش يقرا الموبايل ولا العنوان ولا portal_token.
--  - doctors_directory: الفني يقرا منها id والاسم بس.
--    الـ view لازم تتنفذ بصلاحية صاحبها (security_invoker = false). لو اتنفذت بصلاحية الفني
--    هتعدي على سياسة doctors_select اللي فوق، فهترجّع صفر صفوف. الفلتر على المعمل جوه الـ view نفسها.
--  - profiles: تغيير الدور والحالة والمسح لصاحب المعمل بس (owner بدون admin). الأدمن ميقدرش
--    يغيّر دور أي حد ولا يرقّي نفسه. السيرفر (service role) مش متأثر.
--  - الفحص: supabase/checks/032_doctors_lockdown.sql

begin;

-- صاحب المعمل بس (is_owner بترجع صح للأدمن كمان، فمينفعش نعتمد عليها هنا)
create or replace function public.is_lab_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.lab_role() = 'owner'
$$;

revoke all on function public.is_lab_owner() from public, anon;
grant execute on function public.is_lab_owner() to authenticated;

-- ============ doctors ============

drop policy if exists doctors_select on public.doctors;
create policy doctors_select on public.doctors for select to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner());

drop view if exists public.doctors_directory;
create view public.doctors_directory
with (security_invoker = false) as
select d.id, d.name
from public.doctors d
where d.lab_id = public.current_lab_id();

revoke all on public.doctors_directory from public, anon;
grant select on public.doctors_directory to authenticated;

-- ============ profiles ============

drop policy if exists profiles_update on public.profiles;
drop policy if exists profiles_update_self on public.profiles;
drop policy if exists profiles_update_owner on public.profiles;
drop policy if exists profiles_delete_owner on public.profiles;

-- كل واحد يعدّل بياناته هو (الاسم). الدور والحالة والمعمل بيتثبتوا في الـ trigger تحت.
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy profiles_update_owner on public.profiles for update to authenticated
  using (lab_id = public.current_lab_id() and public.is_lab_owner())
  with check (lab_id = public.current_lab_id() and public.is_lab_owner());

create policy profiles_delete_owner on public.profiles for delete to authenticated
  using (lab_id = public.current_lab_id() and public.is_lab_owner() and id <> auth.uid());

-- حماية ثانية جوه الـ trigger: لو السياسات اتغيّرت بالغلط، غير المالك برضه ميقدرش يغيّر الدور أو الحالة.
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

  -- المستخدم ميغيّرش دوره أو حالته أو معمله بنفسه (حتى لو كان أدمن)
  if auth.uid() = old.id then
    new.role := old.role;
    new.lab_id := old.lab_id;
    new.active := old.active;
    return new;
  end if;

  if not public.is_lab_owner()
     and (new.role is distinct from old.role
          or new.active is distinct from old.active
          or new.lab_id is distinct from old.lab_id) then
    raise exception 'تغيير الدور أو الحالة لصاحب المعمل بس';
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_lock_role on public.profiles;
create trigger profiles_lock_role
  before update on public.profiles
  for each row execute function public.profiles_lock_role();

commit;

notify pgrst, 'reload schema';
