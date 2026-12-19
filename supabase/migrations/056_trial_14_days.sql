-- مفيش باقة مجانية تاني. باقة واحدة (pro): كل معمل جديد بياخدها 14 يوم تجربة،
-- وبعدها الحساب بيتقفل لحد ما يشترك. التطبيق بيقرا trial_ends_at عشان يعرض "فاضل كام يوم في التجربة".
-- المعامل اللي كانت على الباقة المجانية بتاخد 14 يوم تجربة تبدأ من يوم تنفيذ الـ migration دي.
begin;

alter table public.labs add column if not exists trial_ends_at date;

-- المعمل الجديد: الباقة الوحيدة + 14 يوم
alter table public.labs alter column plan set default 'pro';
alter table public.labs alter column plan_expires_at set default ((now() at time zone 'Africa/Cairo')::date + 14);
alter table public.labs alter column trial_ends_at set default ((now() at time zone 'Africa/Cairo')::date + 14);

-- المعامل اللي على المجانية: تجربة 14 يوم من النهارده
update public.labs
set plan = 'pro',
    plan_expires_at = (now() at time zone 'Africa/Cairo')::date + 14,
    trial_ends_at = (now() at time zone 'Africa/Cairo')::date + 14,
    plan_started_at = null,
    plan_cancel_requested_at = null
where plan = 'trial';

-- صاحب المعمل ما يقدرش يغيّر الباقة ولا التجربة ولا يفكّ الإيقاف
create or replace function public.labs_guard_plan()
returns trigger
language plpgsql
as $$
declare
  v_trial_end date := (now() at time zone 'Africa/Cairo')::date + 14;
begin
  if coalesce(auth.role(), '') = 'service_role' or current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.plan := 'pro';
    new.plan_expires_at := v_trial_end;
    new.trial_ends_at := v_trial_end;
    new.plan_started_at := null;
    new.plan_cancel_requested_at := null;
    new.suspended_at := null;
    new.suspended_reason := null;
  elsif new.plan is distinct from old.plan
     or new.plan_expires_at is distinct from old.plan_expires_at
     or new.plan_started_at is distinct from old.plan_started_at
     or new.trial_ends_at is distinct from old.trial_ends_at then
    raise exception 'تغيير الباقة من الإدارة بس';
  elsif new.suspended_at is distinct from old.suspended_at
     or new.suspended_reason is distinct from old.suspended_reason then
    raise exception 'إيقاف المعمل وتفعيله من الإدارة بس';
  end if;
  return new;
end;
$$;

-- من غير اشتراك شغّال (التجربة أو المدفوع) مفيش طلبات جديدة خالص
create or replace function public.orders_enforce_plan_limit() returns trigger language plpgsql as $$
declare
  v_plan text; v_expires date;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if coalesce(auth.role(), '') = 'service_role' or current_user in ('postgres', 'supabase_admin') then return new; end if;
  select plan, plan_expires_at into v_plan, v_expires from public.labs where id = new.lab_id;
  if not found or (v_plan = 'pro' and v_expires is not null and v_expires >= v_today) then return new; end if;
  raise exception 'subscription_expired';
end $$;

commit;
notify pgrst, 'reload schema';
