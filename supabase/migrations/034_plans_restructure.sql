-- إعادة تقسيم الباقات: trial / basic / pro / enterprise.
-- لازم 033 يكون اتنفذ قبله، وخد backup قبل ما تشغّله.
--
-- تحويل المفاتيح القديمة (مفيش معمل بيخسر ميزة، كل باقة جديدة أكبر من أو تساوي القديمة):
--   starter -> trial       (10 طلبات، المالك بس)
--   small   -> basic       (40 طلب، مالك + فني)
--   lab     -> pro         (كان 100 طلب، بقى من غير حد. 5 مستخدمين، المصروفات وصافي الربح والإشعارات)
--   pro     -> enterprise  (المتقدّم: كل حاجة)
-- الاستثناء الوحيد: تحصيل الدفع (إنستاباي وفودافون كاش ورفع الإيصال) كان مفتوح لكل الباقات، وبقى من basic.
-- معامل starter اللي بتستخدمه هتفقده لحد ما تترقّى.
--
-- الـ migration آمن لو اتشغّل مرتين: التحويل بيحصل بس لو القيد القديم (فيه starter) لسه موجود.
-- قبل ما تشغّله: select plan, count(*) from public.labs group by 1 order by 1;  وقارن بعده.
--
-- الحدود هنا لازم تفضل زي src/lib/plans.ts (فيه اختبار بيتأكد):
--   الطلبات: trial = 10، basic = 40، pro و enterprise من غير حد. الفترة 30 يوم من تسجيل المعمل وبتتكرر.
--   المستخدمين (مالك + فنيين): trial = 1، basic = 2، pro = 5، enterprise من غير حد.
--
-- حد المستخدمين بيتفرض في الـ action (رسالة واضحة)، وكمان trigger على profiles
-- عشان محدش يعدّي الحد من خارج الواجهة (إضافة أو إعادة تفعيل). الفحص: supabase/checks/034_plans_restructure.sql

begin;

do $$
declare
  legacy boolean;
  r record;
begin
  select exists (
    select 1
    from pg_constraint con
    where con.conrelid = 'public.labs'::regclass
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%''starter''%'
  ) into legacy;

  for r in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid
     and att.attnum = any (con.conkey)
    where con.conrelid = 'public.labs'::regclass
      and con.contype = 'c'
      and att.attname = 'plan'
  loop
    execute format('alter table public.labs drop constraint %I', r.conname);
  end loop;

  -- UPDATE واحد بـ CASE عشان pro القديمة ما تتحولش مرتين
  if legacy then
    update public.labs
       set plan = case plan
         when 'starter' then 'trial'
         when 'small' then 'basic'
         when 'lab' then 'pro'
         when 'pro' then 'enterprise'
         else plan
       end;
  end if;

  alter table public.labs
    add constraint labs_plan_check check (plan in ('trial', 'basic', 'pro', 'enterprise'));
  alter table public.labs alter column plan set default 'trial';
end $$;

-- صاحب المعمل ما يقدرش يغيّر باقته. المعمل الجديد بيبدأ trial.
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
  elsif new.plan is distinct from old.plan
     or new.plan_expires_at is distinct from old.plan_expires_at
     or new.plan_started_at is distinct from old.plan_started_at then
    raise exception 'تغيير الباقة من الإدارة بس';
  end if;
  return new;
end;
$$;

-- حد الطلبات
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

  -- الباقة المدفوعة لو انتهت بترجع trial
  if v_plan <> 'trial' and v_expires is not null and v_expires < v_today then
    v_plan := 'trial';
  end if;

  v_limit := case v_plan
    when 'trial' then 10
    when 'basic' then 40
    else null
  end;
  if v_limit is null then
    return new;
  end if;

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

-- حد المستخدمين (مالك + فنيين) حسب الباقة. null = من غير حد.
create or replace function public.plan_users_limit(p_plan text, p_expires date)
returns int
language sql
immutable
as $$
  select case
    case
      when p_plan <> 'trial' and p_expires is not null
           and p_expires < (now() at time zone 'Africa/Cairo')::date then 'trial'
      else p_plan
    end
    when 'trial' then 1
    when 'basic' then 2
    when 'pro' then 5
    else null
  end
$$;

-- من غير security definer عشان current_user يبقى الدور الفعلي: السيرفر (service_role) بيتفحص برضه،
-- وSQL Editor (postgres) وhandle_new_user (أول مالك وقت التسجيل) بيعدّوا.
create or replace function public.profiles_enforce_user_limit()
returns trigger
language plpgsql
as $$
declare
  v_plan text;
  v_expires date;
  v_limit int;
  v_count int;
begin
  if current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  -- بنفحص بس لما المستخدم هيبقى شغّال: إضافة جديدة، أو إعادة تفعيل، أو نقل لمعمل تاني
  if new.active is not true then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.active is true and old.lab_id = new.lab_id then
    return new;
  end if;

  select plan, plan_expires_at into v_plan, v_expires from public.labs where id = new.lab_id;
  if not found then
    return new;
  end if;

  v_limit := public.plan_users_limit(v_plan, v_expires);
  if v_limit is null then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('users_limit:' || new.lab_id::text));

  select count(*) into v_count
    from public.profiles
   where lab_id = new.lab_id and active and id <> new.id;

  if v_count >= v_limit then
    raise exception 'plan_users_limit_reached';
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_enforce_user_limit on public.profiles;
create trigger profiles_enforce_user_limit
  before insert or update of active, lab_id on public.profiles
  for each row execute function public.profiles_enforce_user_limit();

commit;

notify pgrst, 'reload schema';

-- معمل النور التجريبي: لو مش على enterprise بعد التحويل، شغّل ده بإيدك بعد ما تتأكد من الاسم.
-- update public.labs set plan = 'enterprise', plan_expires_at = null where name = 'معمل النور';
