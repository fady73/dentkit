-- حد الطلبات على مستوى قاعدة البيانات، عشان لو معملين اتضغط "إضافة" في نفس اللحظة ما يعدّوش الحد.
-- لازم 017 و018 يكونوا اتنفذوا قبله. الحدود هنا لازم تفضل زي src/lib/plans.ts (PLAN_LIMITS):
--   starter = 10 طلب، lab = 100 طلب، pro = من غير حد. الفترة 30 يوم من تاريخ تسجيل المعمل وبتتكرر.
-- الإدراج من SQL Editor أو service role بيعدّي من غير تحقق (للتجارب والإدارة).

create or replace function public.orders_enforce_plan_limit()
returns trigger
language plpgsql
as $$
declare
  v_plan text;
  v_expires date;
  v_created timestamptz;
  v_limit int;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_anchor date;
  v_start date;
  v_end date;
  v_count int;
begin
  if coalesce(auth.role(), '') = 'service_role' or current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  select plan, plan_expires_at, created_at
    into v_plan, v_expires, v_created
    from public.labs
   where id = new.lab_id;
  if not found then
    return new;
  end if;

  -- الباقة المدفوعة لو انتهت بترجع للبداية
  if v_plan <> 'starter' and v_expires is not null and v_expires < v_today then
    v_plan := 'starter';
  end if;

  v_limit := case v_plan when 'starter' then 10 when 'lab' then 100 else null end;
  if v_limit is null then
    return new;
  end if;

  -- قفل لكل معمل لحد ما الـ transaction تخلص، فالإدراجات المتزامنة بتستنى بعض
  perform pg_advisory_xact_lock(hashtext('orders_limit:' || new.lab_id::text));

  v_anchor := (v_created at time zone 'Africa/Cairo')::date;
  v_start := v_anchor + (greatest(0, v_today - v_anchor) / 30) * 30;
  v_end := v_start + 30;

  select count(*) into v_count
    from public.orders
   where lab_id = new.lab_id
     and received_on >= v_start
     and received_on < v_end;

  if v_count >= v_limit then
    raise exception 'plan_limit_reached';
  end if;

  return new;
end;
$$;

drop trigger if exists orders_enforce_plan_limit on public.orders;
create trigger orders_enforce_plan_limit
  before insert on public.orders
  for each row execute function public.orders_enforce_plan_limit();
