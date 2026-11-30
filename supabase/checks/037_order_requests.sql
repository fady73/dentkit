-- فحص 037: طلبات الدكاترة من الصفحة العامة.
-- شغّله بعد 037. بيتنفذ جوه transaction وبيتراجع في الآخر، فمفيش حاجة بتتغيّر.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع نتيجة "كل الفحوصات عدّت".

begin;

do $$
declare
  t text;
  n int;
begin
  -- 1) RLS على كل الجداول
  foreach t in array array['order_requests', 'order_request_files', 'public_submit_log', 'lab_notifications'] loop
    if not exists (select 1 from pg_class where oid = ('public.' || t)::regclass and relrowsecurity) then
      raise exception 'FAIL 1: RLS مش مفعّل على %', t;
    end if;
    if exists (
      select 1 from information_schema.role_table_grants
       where table_schema = 'public' and table_name = t and grantee = 'anon'
    ) then
      raise exception 'FAIL 2: anon ليه صلاحيات على %', t;
    end if;
  end loop;

  -- 2) authenticated مالوش insert/delete على أي جدول، وpublic_submit_log مقفول عليه تمامًا
  if exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public'
       and table_name in ('order_requests', 'order_request_files', 'public_submit_log', 'lab_notifications')
       and grantee = 'authenticated' and privilege_type in ('INSERT', 'DELETE', 'TRUNCATE')
  ) then
    raise exception 'FAIL 3: authenticated ليه insert/delete على جداول الطلبات';
  end if;
  if exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'public_submit_log' and grantee = 'authenticated'
  ) then
    raise exception 'FAIL 4: authenticated ليه صلاحيات على public_submit_log';
  end if;

  -- 3) submit_order_request: service_role بس
  if has_function_privilege('anon', 'public.submit_order_request(text,text,text,text,text,text,text,text,text[],text[],text,text,date)', 'execute')
     or has_function_privilege('authenticated', 'public.submit_order_request(text,text,text,text,text,text,text,text,text[],text[],text,text,date)', 'execute') then
    raise exception 'FAIL 5: submit_order_request مفتوحة لـ anon/authenticated (الـ captcha هيتعدّى)';
  end if;
  if not has_function_privilege('service_role', 'public.submit_order_request(text,text,text,text,text,text,text,text,text[],text[],text,text,date)', 'execute') then
    raise exception 'FAIL 6: submit_order_request مش متاحة لـ service_role';
  end if;

  -- 4) القبول والرفض للمسجّلين بس، وexpire لـ service_role بس
  if has_function_privilege('anon', 'public.accept_order_request(uuid,uuid,boolean)', 'execute')
     or has_function_privilege('anon', 'public.reject_order_request(uuid,text)', 'execute') then
    raise exception 'FAIL 7: القبول أو الرفض مفتوح لـ anon';
  end if;
  if has_function_privilege('authenticated', 'public.expire_order_requests()', 'execute')
     or has_function_privilege('anon', 'public.expire_order_requests()', 'execute') then
    raise exception 'FAIL 8: expire_order_requests مفتوحة لـ anon/authenticated';
  end if;

  -- 5) accept_order_request لازم تكون SECURITY INVOKER (غير كده حد الباقة مش هيتحسب)
  select count(*) into n from pg_proc
   where oid = 'public.accept_order_request(uuid,uuid,boolean)'::regprocedure and prosecdef;
  if n <> 0 then
    raise exception 'FAIL 9: accept_order_request بقت SECURITY DEFINER، حد الباقة مش هيتحسب';
  end if;

  -- 6) bucket خاص ومفيش policies عليه
  if not exists (select 1 from storage.buckets where id = 'order-request-files' and public = false and file_size_limit = 20971520) then
    raise exception 'FAIL 10: bucket order-request-files مش خاص أو الحد غلط';
  end if;
  if exists (
    select 1 from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and (qual ilike '%order-request-files%' or with_check ilike '%order-request-files%')
  ) then
    raise exception 'FAIL 11: فيه policy على bucket order-request-files';
  end if;
end $$;

-- authenticated مايقدرش يكتب ولا يقرا السجل
do $$
begin
  set local role authenticated;
  begin
    insert into public.order_requests (lab_id, doctor_name, doctor_phone, patient_name, work_type_code, teeth, due_date)
    values (gen_random_uuid(), 'x', '01000000000', 'y', 'z', array['11'], current_date);
    raise exception 'FAIL 12: authenticated قدر يضيف طلب مباشرة';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.public_submit_log;
    raise exception 'FAIL 13: authenticated قدر يقرا public_submit_log';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

-- السلوك: الإدخال والحدود
do $$
declare
  l uuid;
  wt text;
  ip text := repeat('a', 32);
  ph text := repeat('b', 32);
  r jsonb;
  i int;
begin
  select id into l from public.labs limit 1;
  select code into wt from public.work_types where lab_id = l and is_active limit 1;
  if l is null or wt is null then
    raise notice 'مفيش معمل أو نوع شغل، فحوصات السلوك اتخطت';
    return;
  end if;

  delete from public.lab_public_pages where lab_id = l;
  insert into public.lab_public_pages (lab_id, slug, is_published, accept_requests)
  values (l, 'check-requests', true, false);
  update public.labs set plan = 'basic', plan_expires_at = null, suspended_at = null where id = l;

  -- الاستقبال مقفول
  begin
    perform public.submit_order_request('check-requests', ip, ph, 'دكتور تجربة', '01012345678', null, 'مريض', wt,
      array['11'], array[]::text[], 'A1', null, current_date + 3);
    raise exception 'FAIL 14: الطلب اتقبل والاستقبال مقفول';
  exception when others then
    if sqlerrm <> 'requests_closed' then raise exception 'FAIL 14: متوقع requests_closed لكن %', sqlerrm; end if;
  end;

  update public.lab_public_pages set accept_requests = true where lab_id = l;

  -- نوع شغل غلط
  begin
    perform public.submit_order_request('check-requests', ip, ph, 'دكتور تجربة', '01012345678', null, 'مريض', 'no-such-code',
      array['11'], array[]::text[], 'A1', null, current_date + 3);
    raise exception 'FAIL 15: نوع شغل غلط اتقبل';
  exception when others then
    if sqlerrm <> 'bad_work_type' then raise exception 'FAIL 15: متوقع bad_work_type لكن %', sqlerrm; end if;
  end;

  -- تاريخ قديم
  begin
    perform public.submit_order_request('check-requests', ip, ph, 'دكتور تجربة', '01012345678', null, 'مريض', wt,
      array['11'], array[]::text[], 'A1', null, current_date - 5);
    raise exception 'FAIL 16: تاريخ قديم اتقبل';
  exception when others then
    if sqlerrm <> 'bad_due_date' then raise exception 'FAIL 16: متوقع bad_due_date لكن %', sqlerrm; end if;
  end;

  -- 3 طلبات تعدّي، والرابع بنفس الرقم يترفض
  for i in 1..3 loop
    r := public.submit_order_request('check-requests', repeat(chr(97 + i), 32), ph, 'دكتور تجربة', '01012345678', null,
      'مريض ' || i, wt, array['11'], array[]::text[], 'A1', null, current_date + 3);
    if r is null or (r ->> 'id') is null then raise exception 'FAIL 17: الطلب % ما اتسجلش', i; end if;
  end loop;
  begin
    perform public.submit_order_request('check-requests', repeat('z', 32), ph, 'دكتور تجربة', '01012345678', null,
      'مريض 4', wt, array['11'], array[]::text[], 'A1', null, current_date + 3);
    raise exception 'FAIL 18: الحد بالرقم مش شغّال';
  exception when others then
    if sqlerrm <> 'rate_limited' then raise exception 'FAIL 18: متوقع rate_limited لكن %', sqlerrm; end if;
  end;

  -- الطلبات ما دخلتش orders
  if exists (select 1 from public.orders where lab_id = l and patient_name like 'مريض %' and created_at > now() - interval '1 minute') then
    raise exception 'FAIL 19: الطلب المعلّق دخل جدول orders';
  end if;

  -- إشعار للمعمل
  if not exists (select 1 from public.lab_notifications where lab_id = l and kind = 'doctor_order' and read_at is null) then
    raise exception 'FAIL 20: مفيش إشعار doctor_order';
  end if;

  -- باقة تجريبية = الاستقبال مقفول
  update public.labs set plan = 'trial' where id = l;
  begin
    perform public.submit_order_request('check-requests', repeat('y', 32), repeat('c', 32), 'دكتور', '01012345678', null,
      'مريض', wt, array['11'], array[]::text[], 'A1', null, current_date + 3);
    raise exception 'FAIL 21: باقة trial قبلت طلبات';
  exception when others then
    if sqlerrm <> 'requests_closed' then raise exception 'FAIL 21: متوقع requests_closed لكن %', sqlerrm; end if;
  end;

  -- الانتهاء
  update public.labs set plan = 'basic' where id = l;
  update public.order_requests set expires_at = now() - interval '1 day' where lab_id = l;
  if public.expire_order_requests() < 1 then
    raise exception 'FAIL 22: expire_order_requests ما انتهتش حاجة';
  end if;
  if exists (select 1 from public.order_requests where lab_id = l and status = 'pending_review') then
    raise exception 'FAIL 23: طلبات منتهية لسه معلّقة';
  end if;
end $$;

select 'كل الفحوصات عدّت' as result;

rollback;
