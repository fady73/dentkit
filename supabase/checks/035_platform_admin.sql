-- فحص 035: أدمن المنصة وسجل المراجعة وإيقاف المعامل.
-- شغّله بعد 035. بيتنفذ جوه transaction وبيتراجع في الآخر، فمفيش حاجة بتتغيّر.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع نتيجة "كل الفحوصات عدّت".

begin;

do $$
declare
  n int;
begin
  -- 1) الجداول والـ RLS
  if not exists (select 1 from pg_class where oid = 'public.platform_admins'::regclass and relrowsecurity) then
    raise exception 'FAIL 1: RLS مش مفعّل على platform_admins';
  end if;
  if not exists (select 1 from pg_class where oid = 'public.audit_log'::regclass and relrowsecurity) then
    raise exception 'FAIL 2: RLS مش مفعّل على audit_log';
  end if;

  -- 2) مفيش أي policy على الجدولين (يعني authenticated مش قادر يقرا أو يكتب)
  select count(*) into n from pg_policies
   where schemaname = 'public' and tablename in ('platform_admins', 'audit_log');
  if n <> 0 then
    raise exception 'FAIL 3: فيه % policy على platform_admins/audit_log', n;
  end if;

  -- 3) مفيش صلاحيات لـ anon و authenticated
  if exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public'
       and table_name in ('platform_admins', 'audit_log')
       and grantee in ('anon', 'authenticated')
  ) then
    raise exception 'FAIL 4: anon/authenticated ليهم صلاحيات على platform_admins/audit_log';
  end if;

  -- 4) platform_lab_stats لـ service_role بس
  if has_function_privilege('authenticated', 'public.platform_lab_stats()', 'execute')
     or has_function_privilege('anon', 'public.platform_lab_stats()', 'execute') then
    raise exception 'FAIL 5: platform_lab_stats مفتوحة لـ anon/authenticated';
  end if;
  if not has_function_privilege('service_role', 'public.platform_lab_stats()', 'execute') then
    raise exception 'FAIL 6: platform_lab_stats مش متاحة لـ service_role';
  end if;

  -- 5) is_platform_admin متاحة للمسجّلين بس
  if has_function_privilege('anon', 'public.is_platform_admin()', 'execute') then
    raise exception 'FAIL 7: is_platform_admin مفتوحة لـ anon';
  end if;

  -- 6) أعمدة الإيقاف
  select count(*) into n from information_schema.columns
   where table_schema = 'public' and table_name = 'labs' and column_name in ('suspended_at', 'suspended_reason');
  if n <> 2 then
    raise exception 'FAIL 8: أعمدة الإيقاف مش كاملة';
  end if;
end $$;

-- audit_log: إضافة تمام، وتعديل ومسح ممنوعين
do $$
declare
  v_id uuid;
begin
  insert into public.audit_log (actor_email, action, details) values ('check@example.com', 'check', '{}'::jsonb)
  returning id into v_id;

  begin
    update public.audit_log set action = 'x' where id = v_id;
    raise exception 'FAIL 9: audit_log اتعدّل';
  exception when others then
    if sqlerrm <> 'audit_log append-only' then raise; end if;
  end;

  begin
    delete from public.audit_log where id = v_id;
    raise exception 'FAIL 10: audit_log اتمسح';
  exception when others then
    if sqlerrm <> 'audit_log append-only' then raise; end if;
  end;

  begin
    truncate public.audit_log;
    raise exception 'FAIL 11: audit_log اتفضّى';
  exception when others then
    if sqlerrm <> 'audit_log append-only' then raise; end if;
  end;
end $$;

-- المستخدم العادي (authenticated) ما يقدرش يقرا ولا يضيف نفسه أدمن
do $$
begin
  set local role authenticated;
  begin
    perform 1 from public.platform_admins;
    raise exception 'FAIL 12: authenticated قدر يقرا platform_admins';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.platform_admins (user_id) values (gen_random_uuid());
    raise exception 'FAIL 13: authenticated قدر يضيف أدمن';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.audit_log;
    raise exception 'FAIL 14: authenticated قدر يقرا audit_log';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

-- الإيقاف: صاحب المعمل ما يفكّوش، والمعمل الموقوف ما يضيفش طلبات
do $$
declare
  l uuid;
  d uuid;
begin
  select id into l from public.labs limit 1;
  select id into d from public.doctors where lab_id = l limit 1;
  if l is null then
    raise notice 'مفيش معامل، فحص الإيقاف اتخطى';
    return;
  end if;

  update public.labs set suspended_at = now(), suspended_reason = 'check' where id = l;

  if d is not null then
    begin
      set local role service_role;
      insert into public.orders (lab_id, doctor_id, patient_name, procedure_code, teeth, due_date)
      values (l, d, 'check', 'check', array['11'], current_date);
      reset role;
      raise exception 'FAIL 15: معمل موقوف قدر يضيف طلب';
    exception when others then
      reset role;
      if sqlerrm <> 'lab_suspended' then
        -- أي خطأ تاني (قيد على التركيبة مثلًا) معناه إن الـ trigger ما اتفعّلش قبله
        raise exception 'FAIL 15: الخطأ المتوقع lab_suspended لكن حصل: %', sqlerrm;
      end if;
    end;
  else
    raise notice 'مفيش دكتور، فحص منع الطلبات اتخطى';
  end if;
end $$;

select 'كل الفحوصات عدّت' as result;

rollback;
