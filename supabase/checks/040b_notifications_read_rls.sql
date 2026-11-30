-- فحص: المستخدم يقدر يعلّم إشعاراته هو بس كمقروءة، ويعدّل read_at بس (من 040).
-- شغّله في SQL Editor في أي وقت. قراءة بس، مفيش أي تعديل.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع "OK: صلاحيات قراءة الإشعارات سليمة".

do $$
declare
  v_policy record;
begin
  if not exists (select 1 from pg_class where oid = 'public.lab_notifications'::regclass and relrowsecurity) then
    raise exception 'FAIL 1: RLS مش شغالة على lab_notifications';
  end if;

  select * into v_policy from pg_policies
   where schemaname = 'public' and tablename = 'lab_notifications' and policyname = 'lab_notifications_own_update';
  if not found then
    raise exception 'FAIL 2: policy lab_notifications_own_update ناقصة (شغّل 040)';
  end if;
  if v_policy.qual not like '%user_id = auth.uid()%' or coalesce(v_policy.with_check, '') not like '%user_id = auth.uid()%' then
    raise exception 'FAIL 3: policy التعديل مش مقصورة على user_id = auth.uid()';
  end if;

  -- مفيش policy تعديل تانية أوسع (زي owner_update القديمة من 037/044)
  if exists (select 1 from pg_policies
              where schemaname = 'public' and tablename = 'lab_notifications'
                and cmd in ('UPDATE', 'ALL') and policyname <> 'lab_notifications_own_update') then
    raise exception 'FAIL 4: فيه policy تعديل تانية على lab_notifications (ممكن تسمح بتعديل إشعارات حد تاني)';
  end if;

  -- authenticated يعدّل read_at بس
  if not exists (select 1 from information_schema.column_privileges
                  where table_schema = 'public' and table_name = 'lab_notifications'
                    and grantee = 'authenticated' and privilege_type = 'UPDATE' and column_name = 'read_at') then
    raise exception 'FAIL 5: authenticated مش قادر يعدّل read_at';
  end if;
  if exists (select 1 from information_schema.column_privileges
              where table_schema = 'public' and table_name = 'lab_notifications'
                and grantee = 'authenticated' and privilege_type = 'UPDATE' and column_name <> 'read_at') then
    raise exception 'FAIL 6: authenticated يقدر يعدّل أعمدة غير read_at';
  end if;
  if exists (select 1 from information_schema.table_privileges
              where table_schema = 'public' and table_name = 'lab_notifications'
                and grantee in ('authenticated', 'anon') and privilege_type in ('UPDATE', 'DELETE', 'INSERT')) then
    raise exception 'FAIL 7: فيه صلاحية تعديل/حذف/إضافة على الجدول كله لـ authenticated أو anon';
  end if;

  -- التحديث اللحظي للجرس في باقي التابات
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lab_notifications') then
    raise exception 'FAIL 8: lab_notifications مش في supabase_realtime (الجرس مش هيتحدث لحظيًا)';
  end if;

  raise notice 'OK: صلاحيات قراءة الإشعارات سليمة';
end $$;
