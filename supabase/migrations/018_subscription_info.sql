-- بيانات الاشتراك اللي بتظهر لصاحب المعمل في صفحة "الاشتراك". لازم 017 يكون اتنفذ قبله.

alter table public.labs add column if not exists plan_started_at date;
-- لو صاحب المعمل طلب إلغاء التجديد (الاشتراك بيكمل لحد تاريخ الانتهاء وبعدين بيرجع مجاني)
alter table public.labs add column if not exists plan_cancel_requested_at timestamptz;

-- صاحب المعمل يقدر يطلب الإلغاء، لكن مايقدرش يغيّر الباقة أو تاريخ البداية أو الانتهاء بنفسه
create or replace function public.labs_guard_plan()
returns trigger
language plpgsql
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.plan := 'starter';
    new.plan_expires_at := null;
    new.plan_started_at := null;
    new.plan_cancel_requested_at := null;
  elsif new.plan is distinct from old.plan
     or new.plan_expires_at is distinct from old.plan_expires_at
     or new.plan_started_at is distinct from old.plan_started_at then
    raise exception 'تغيير الباقة من الإدارة بس';
  end if;
  return new;
end;
$$;
