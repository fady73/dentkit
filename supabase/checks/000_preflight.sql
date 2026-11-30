-- فحص قبل 033: هل الـ migrations من 017 لـ 032 متطبقة على الداتابيز دي؟
-- للقراءة بس، مفيش أي تغيير. شغّله في SQL Editor على مشروع الإنتاج.
-- كل صف: رقم الـ migration والنتيجة. لو أي صف applied = false، نفّذ الملف ده الأول قبل ما تكمل.
-- خد backup قبل 033 (شوف التعليمات تحت).
--
-- Backup (واحدة من الاتنين):
--   1) Supabase Dashboard > Database > Backups > Create backup (أو Restore points).
--   2) من الجهاز:  pg_dump "<connection string>" --no-owner --format=custom --file=dentkit-before-033.dump
--   الـ connection string من Project Settings > Database. احتفظ بالملف خارج المشروع.

with checks(migration, what, applied) as (
  values
    ('017', 'labs.plan', exists (
      select 1 from information_schema.columns where table_schema = 'public' and table_name = 'labs' and column_name = 'plan')),
    ('018', 'labs.plan_started_at', exists (
      select 1 from information_schema.columns where table_schema = 'public' and table_name = 'labs' and column_name = 'plan_started_at')),
    ('019', 'trigger orders_enforce_plan_limit', exists (
      select 1 from pg_trigger where tgname = 'orders_enforce_plan_limit' and not tgisinternal)),
    ('020', 'labs.governorate', exists (
      select 1 from information_schema.columns where table_schema = 'public' and table_name = 'labs' and column_name = 'governorate')),
    ('021', 'support_tickets', to_regclass('public.support_tickets') is not null),
    ('022', 'labs_plan_check فيه small', exists (
      select 1 from pg_constraint where conrelid = 'public.labs'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%small%')),
    ('023', 'lab_drive', to_regclass('public.lab_drive') is not null),
    ('024', 'labs.intake_token index', to_regclass('public.labs_intake_token_key') is not null),
    ('025', 'labs.intake_slug index', to_regclass('public.labs_intake_slug_key') is not null),
    ('026', 'policy orders_delete', exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = 'orders' and policyname = 'orders_delete')),
    ('027', 'orders.confirmed_at و labs.instapay', (
      select count(*) = 2 from information_schema.columns
      where table_schema = 'public'
        and ((table_name = 'orders' and column_name = 'confirmed_at') or (table_name = 'labs' and column_name = 'instapay')))),
    ('028', 'work_types و order_pricing', to_regclass('public.work_types') is not null and to_regclass('public.order_pricing') is not null),
    ('029', 'lab_payment_methods و payment_claims', to_regclass('public.lab_payment_methods') is not null and to_regclass('public.payment_claims') is not null),
    ('030', 'whatsapp_messages.channel', exists (
      select 1 from information_schema.columns where table_schema = 'public' and table_name = 'whatsapp_messages' and column_name = 'channel')),
    ('031', 'profiles.invited_at و lab_role()', exists (
      select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'invited_at')
      and to_regprocedure('public.lab_role(uuid)') is not null),
    ('032', 'doctors_directory (id, name) و doctors_select للمالك', (
      select coalesce(array_agg(column_name::text order by column_name) = array['id', 'name'], false)
      from information_schema.columns where table_schema = 'public' and table_name = 'doctors_directory')
      and exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'doctors' and policyname = 'doctors_select' and qual like '%is_owner%'))
)
select migration, what, applied from checks
union all
select 'الكل', case when bool_and(applied) then 'كله متطبق، كمّل' else 'فيه migration ناقص، اتوقف' end, bool_and(applied) from checks
order by 1;
