-- 047: إسناد الطلب لفني (orders.assigned_to) + إشعار "اتسندلك طلب".
-- لازم 039 يكون اتطبق قبله (profiles.archived_at). خد backup قبل ما تشغّله. آمن لو اتشغّل أكتر من مرة.
-- الفحص: supabase/checks/047_order_assignment.sql
--
-- القواعد:
--  * assigned_to اختياري (null = مش متسند لحد، وكل الفنيين بيشوفوه في ملخصهم).
--  * المسند ليه لازم يكون من نفس المعمل، مالك أو فني، شغّال (active) وغير مؤرشف.
--  * الإسناد وتغييره للمالك بس. السيرفر (service role) مش مقيّد.
--  * لو حساب الفني اتمسح العمود بيرجع null (on delete set null). الفني المؤرشف بيفضل اسمه على الطلبات القديمة.
--  * مفيش تغيير في صلاحيات القراءة: الفنيين لسه بيشوفوا طلبات المعمل كلها، والفلتر "طلباتي" في الواجهة بس.

begin;

do $$
begin
  if to_regclass('public.orders') is null or to_regclass('public.profiles') is null then
    raise exception '047: جدول orders أو profiles مش موجود';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name = 'archived_at') then
    raise exception '047: لازم تطبّق 039 الأول (profiles.archived_at)';
  end if;
end $$;

alter table public.orders
  add column if not exists assigned_to uuid references public.profiles(id) on delete set null;

create index if not exists orders_assigned_to_idx
  on public.orders (lab_id, assigned_to)
  where assigned_to is not null;

create or replace function public.orders_assign_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p record;
begin
  if tg_op = 'INSERT' and new.assigned_to is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.assigned_to is not distinct from old.assigned_to then
    return new;
  end if;

  -- مستخدم مسجّل دخول (مش service role / SQL Editor): الإسناد للمالك بس
  if auth.uid() is not null and not public.is_owner() then
    raise exception 'إسناد الطلب لصاحب المعمل بس';
  end if;

  if new.assigned_to is not null then
    select lab_id, role, active, archived_at into p from public.profiles where id = new.assigned_to;
    if not found
       or p.lab_id is distinct from new.lab_id
       or p.role not in ('owner', 'technician')
       or coalesce(p.active, false) is not true
       or p.archived_at is not null then
      raise exception 'الفني ده مش متاح للإسناد';
    end if;
  end if;

  return new;
end
$$;

drop trigger if exists orders_assign_guard on public.orders;
create trigger orders_assign_guard
  before insert or update of assigned_to on public.orders
  for each row execute function public.orders_assign_guard();

commit;

notify pgrst, 'reload schema';
