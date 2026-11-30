-- فحص 044: صفحة المعمل العامة وطلبات الدكاترة منها.
-- شغّله في SQL Editor بعد 044. بيعمل معمل تجريبي جوه transaction وبيتراجع في الآخر، فمفيش حاجة بتتغيّر.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع "OK: كل فحوص 044 عدّت".

begin;

-- ===== الصلاحيات والهيكل =====
do $$
declare
  t text;
  c text;
  n int;
begin
  foreach t in array array['lab_public_pages', 'order_requests', 'order_request_files', 'public_submit_log'] loop
    if not exists (select 1 from pg_class where oid = ('public.' || t)::regclass and relrowsecurity) then
      raise exception 'FAIL 1: RLS مش مفعّل على %', t;
    end if;
    if exists (select 1 from information_schema.role_table_grants
                where table_schema = 'public' and table_name = t and grantee = 'anon') then
      raise exception 'FAIL 2: anon ليه صلاحيات على %', t;
    end if;
  end loop;

  if exists (select 1 from information_schema.role_table_grants
              where table_schema = 'public'
                and table_name in ('order_requests', 'order_request_files', 'public_submit_log')
                and grantee = 'authenticated' and privilege_type in ('INSERT', 'DELETE', 'TRUNCATE')) then
    raise exception 'FAIL 3: authenticated ليه insert/delete على جداول الطلبات';
  end if;

  -- الأعمدة اللي الكود محتاجها
  foreach c in array array['slug', 'is_published', 'accept_requests', 'tagline', 'description', 'phone', 'whatsapp_phone',
                           'address', 'working_hours', 'theme', 'logo_path', 'intro_message', 'thank_you_message',
                           'services', 'custom_fields', 'form_options', 'updated_at'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'lab_public_pages' and column_name = c) then
      raise exception 'FAIL 4: عمود ناقص في lab_public_pages: %', c;
    end if;
  end loop;
  foreach c in array array['patient_age', 'services', 'answers', 'ref_code', 'teeth', 'due_date', 'patient_name'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'order_requests' and column_name = c) then
      raise exception 'FAIL 5: عمود ناقص في order_requests: %', c;
    end if;
  end loop;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'lab_public_pages'
                and column_name in ('accepts_requests', 'about', 'whatsapp')) then
    raise exception 'FAIL 6: أعمدة قديمة لسه موجودة في lab_public_pages';
  end if;

  -- الدوال: العامة لـ anon، والإرسال لـ service_role بس، والداخلية مقفولة
  if not has_function_privilege('anon', 'public.get_public_lab_page(text)', 'execute')
     or not has_function_privilege('anon', 'public.list_public_lab_slugs()', 'execute') then
    raise exception 'FAIL 7: get_public_lab_page / list_public_lab_slugs مش متاحة لـ anon (043 لسه قافلها؟)';
  end if;
  if has_function_privilege('anon', 'public.slug_available(text)', 'execute')
     or has_function_privilege('anon', 'public.get_my_lab_page_preview()', 'execute') then
    raise exception 'FAIL 8: slug_available أو المعاينة مفتوحة لـ anon';
  end if;
  if has_function_privilege('anon', 'public.lab_page_payload(uuid,boolean)', 'execute')
     or has_function_privilege('authenticated', 'public.lab_page_payload(uuid,boolean)', 'execute') then
    raise exception 'FAIL 9: lab_page_payload مفتوحة (ممكن حد يقرا صفحة مش منشورة)';
  end if;
  if has_function_privilege('anon', 'public.submit_lab_page_request(text,text,text,jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.submit_lab_page_request(text,text,text,jsonb)', 'execute')
     or not has_function_privilege('service_role', 'public.submit_lab_page_request(text,text,text,jsonb)', 'execute') then
    raise exception 'FAIL 10: submit_lab_page_request لازم تكون لـ service_role بس';
  end if;
  if has_function_privilege('anon', 'public.accept_order_request(uuid,uuid,boolean,text,text,text[],text[],date)', 'execute')
     or has_function_privilege('anon', 'public.reject_order_request(uuid,text)', 'execute')
     or has_function_privilege('authenticated', 'public.expire_order_requests()', 'execute') then
    raise exception 'FAIL 11: القبول/الرفض/الانتهاء مفتوح لحد مش المفروض';
  end if;
  select count(*) into n from pg_proc
   where oid = 'public.accept_order_request(uuid,uuid,boolean,text,text,text[],text[],date)'::regprocedure and prosecdef;
  if n <> 0 then
    raise exception 'FAIL 12: accept_order_request بقت SECURITY DEFINER، حد الباقة مش هيتحسب';
  end if;
  if to_regprocedure('public.submit_order_request(text,text,text,text,text,text,text,text,text[],text[],text,text,date)') is not null then
    raise exception 'FAIL 13: النسخة القديمة من submit_order_request لسه موجودة';
  end if;

  -- الكلمات المحجوزة
  if not public.is_reserved_slug('admin') or not public.is_reserved_slug('requests') or public.is_reserved_slug('my-lab') then
    raise exception 'FAIL 14: قايمة الكلمات المحجوزة غلط';
  end if;

  -- الـ buckets
  if not exists (select 1 from storage.buckets where id = 'order-request-files' and public = false) then
    raise exception 'FAIL 15: bucket order-request-files مش خاص';
  end if;
  if not exists (select 1 from storage.buckets where id = 'lab-page-assets' and public = true) then
    raise exception 'FAIL 16: bucket lab-page-assets مش موجود';
  end if;

  -- الباقات: basic وفوق، والمنتهية مقفولة
  if public.plan_allows_lab_page('trial', null) or not public.plan_allows_lab_page('basic', null)
     or not public.plan_allows_lab_page('pro', null) or not public.plan_allows_lab_page('enterprise', null)
     or public.plan_allows_lab_page('pro', current_date - 10) then
    raise exception 'FAIL 17: plan_allows_lab_page مش مطابقة لـ plans.ts';
  end if;
end $$;

-- ===== معمل تجريبي =====
do $$
declare
  v_lab uuid := gen_random_uuid();
  v_owner uuid := gen_random_uuid();
  v_tech uuid := gen_random_uuid();
  v_wt text := 'chk_crown_044';
  r jsonb;
  k text;
  ip text := repeat('a', 32);
  ph text := repeat('b', 32);
  base jsonb;
  i int;
begin
  insert into public.labs (id, name, plan) values (v_lab, 'معمل فحص 044', 'basic');
  insert into public.work_types (lab_id, code, name) values (v_lab, v_wt, 'تاج تجربة');

  insert into auth.users (id, email, aud, role) values
    (v_owner, 'chk-044-owner@example.test', 'authenticated', 'authenticated'),
    (v_tech, 'chk-044-tech@example.test', 'authenticated', 'authenticated');
  insert into public.profiles (id, lab_id, full_name, email, role, active) values
    (v_owner, v_lab, 'مالك فحص', 'chk-044-owner@example.test', 'owner', true),
    (v_tech, v_lab, 'فني فحص', 'chk-044-tech@example.test', 'technician', true);

  -- slug غلط أو محجوز
  foreach k in array array['ab', 'Abc', '-abc', 'abc-', 'a--bc', 'ab_c', 'admin', 'مصر-لاب'] loop
    begin
      insert into public.lab_public_pages (lab_id, slug) values (v_lab, k);
      raise exception 'FAIL 20: slug "%" اتقبل', k;
    exception
      when check_violation then null;
      when others then
        if sqlerrm like 'FAIL%' then raise; end if;
        if sqlerrm <> 'slug_reserved' then raise; end if;
    end;
  end loop;

  insert into public.lab_public_pages (lab_id, slug, is_published, accept_requests, theme, services, custom_fields, form_options)
  values (
    v_lab, 'chk-lab-044', false, false, 'violet',
    '[{"id":"s1","name":"زيركون","note":"شغل ألماني","price_from":900,"show_price":true},
      {"id":"s2","name":"طقم كامل","price_from":5000,"show_price":false}]'::jsonb,
    '[{"id":"f1","label":"نوع الطبعة","type":"choice","options":["ديجيتال","عادية"],"required":true},
      {"id":"f2","label":"ملاحظة إضافية","type":"text","required":false}]'::jsonb,
    '{"teeth":true,"shade":true}'::jsonb
  );

  -- مش منشورة = مش ظاهرة
  if public.get_public_lab_page('chk-lab-044') is not null then
    raise exception 'FAIL 21: صفحة مش منشورة ظهرت';
  end if;

  update public.lab_public_pages set is_published = true where lab_id = v_lab;
  r := public.get_public_lab_page('chk-lab-044');
  if r is null then raise exception 'FAIL 22: صفحة منشورة ما ظهرتش'; end if;
  for k in select jsonb_object_keys(r) loop
    if k not in ('slug', 'name', 'tagline', 'description', 'city', 'governorate', 'address', 'phone', 'whatsapp',
                 'hours', 'theme', 'logo_path', 'services', 'fields', 'form', 'intro', 'thank_you', 'can_request') then
      raise exception 'FAIL 23: حقل غير مسموح في الصفحة العامة: %', k;
    end if;
  end loop;
  if r ? 'lab_id' or r::text ilike '%portal_token%' or r::text ilike '%track_token%' or r::text ilike '%intake%' then
    raise exception 'FAIL 24: بيانات داخلية ظاهرة في الصفحة العامة';
  end if;
  if (r -> 'services' -> 0 ->> 'price_from')::numeric is distinct from 900 then
    raise exception 'FAIL 25: سعر "ابتداءً من" المفعّل مش ظاهر';
  end if;
  if (r -> 'services' -> 1 -> 'price_from') <> 'null'::jsonb or r::text like '%5000%' then
    raise exception 'FAIL 26: سعر خدمة مش مفعّل لها السعر ظهر';
  end if;
  if (r ->> 'can_request')::boolean then
    raise exception 'FAIL 27: can_request = true والاستقبال مقفول';
  end if;

  -- الباقة والإيقاف
  update public.labs set plan = 'trial' where id = v_lab;
  if public.get_public_lab_page('chk-lab-044') is not null then raise exception 'FAIL 28: باقة trial صفحتها ظاهرة'; end if;
  update public.labs set plan = 'pro', plan_expires_at = current_date - 3 where id = v_lab;
  if public.get_public_lab_page('chk-lab-044') is not null then raise exception 'FAIL 29: باقة منتهية صفحتها ظاهرة'; end if;
  update public.labs set plan = 'basic', plan_expires_at = null, suspended_at = now() where id = v_lab;
  if public.get_public_lab_page('chk-lab-044') is not null then raise exception 'FAIL 30: معمل موقوف صفحته ظاهرة'; end if;
  if exists (select 1 from public.list_public_lab_slugs() where slug = 'chk-lab-044') then
    raise exception 'FAIL 31: معمل موقوف ظاهر في sitemap';
  end if;
  update public.labs set suspended_at = null where id = v_lab;

  -- الإرسال
  base := jsonb_build_object(
    'doctor_name', 'د. فحص', 'doctor_phone', '01012345678', 'services', jsonb_build_array('s1'),
    'teeth', jsonb_build_array('11', '21'), 'shade', 'A2', 'due_date', (current_date + 5)::text,
    'answers', jsonb_build_array(jsonb_build_object('id', 'f1', 'value', 'ديجيتال'))
  );

  begin
    perform public.submit_lab_page_request('chk-lab-044', ip, ph, base);
    raise exception 'FAIL 32: طلب اتقبل والاستقبال مقفول';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'requests_closed' then raise exception 'FAIL 32: متوقع requests_closed لكن %', sqlerrm; end if;
  end;

  update public.lab_public_pages set accept_requests = true where lab_id = v_lab;
  if not (public.get_public_lab_page('chk-lab-044') ->> 'can_request')::boolean then
    raise exception 'FAIL 33: can_request = false والاستقبال مفتوح';
  end if;

  begin
    perform public.submit_lab_page_request('chk-lab-044', ip, ph, base || '{"services":["nope"]}'::jsonb);
    raise exception 'FAIL 34: خدمة مش موجودة اتقبلت';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_service' then raise exception 'FAIL 34: متوقع bad_service لكن %', sqlerrm; end if;
  end;
  begin
    perform public.submit_lab_page_request('chk-lab-044', ip, ph, base || '{"answers":[]}'::jsonb);
    raise exception 'FAIL 35: سؤال إجباري من غير إجابة اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'missing_answer' then raise exception 'FAIL 35: متوقع missing_answer لكن %', sqlerrm; end if;
  end;
  begin
    perform public.submit_lab_page_request('chk-lab-044', ip, ph, base || '{"answers":[{"id":"f1","value":"حاجة تانية"}]}'::jsonb);
    raise exception 'FAIL 36: اختيار مش من الاختيارات اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_answer' then raise exception 'FAIL 36: متوقع bad_answer لكن %', sqlerrm; end if;
  end;
  begin
    perform public.submit_lab_page_request('chk-lab-044', ip, ph, base || '{"teeth":["99"]}'::jsonb);
    raise exception 'FAIL 37: سنة غلط اتقبلت';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_teeth' then raise exception 'FAIL 37: متوقع bad_teeth لكن %', sqlerrm; end if;
  end;
  begin
    perform public.submit_lab_page_request('chk-lab-044', ip, ph, base || jsonb_build_object('due_date', (current_date - 2)::text));
    raise exception 'FAIL 38: تاريخ قديم اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_due_date' then raise exception 'FAIL 38: متوقع bad_due_date لكن %', sqlerrm; end if;
  end;
  begin
    perform public.submit_lab_page_request('chk-lab-044', ip, ph, base || '{"doctor_phone":"12345"}'::jsonb);
    raise exception 'FAIL 39: موبايل غلط اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_doctor_phone' then raise exception 'FAIL 39: متوقع bad_doctor_phone لكن %', sqlerrm; end if;
  end;

  -- 3 طلبات تعدّي بنفس الرقم، والرابع يترفض
  for i in 1..3 loop
    r := public.submit_lab_page_request('chk-lab-044', repeat(chr(99 + i), 32), ph,
                                        base || jsonb_build_object('patient_name', 'مريض ' || i));
    if (r ->> 'id') is null or (r ->> 'ref') !~ '^[0-9]{6,8}$' then
      raise exception 'FAIL 40: الطلب % ما اتسجلش أو رقمه المرجعي غلط', i;
    end if;
  end loop;
  begin
    perform public.submit_lab_page_request('chk-lab-044', repeat('z', 32), ph, base);
    raise exception 'FAIL 41: الحد بالرقم مش شغّال';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'rate_limited' then raise exception 'FAIL 41: متوقع rate_limited لكن %', sqlerrm; end if;
  end;

  if exists (select 1 from public.orders where lab_id = v_lab) then
    raise exception 'FAIL 42: الطلب المعلّق دخل جدول orders';
  end if;
  if not exists (select 1 from public.order_requests
                  where lab_id = v_lab and services = array['زيركون'] and teeth = array['11', '21']
                    and answers -> 0 ->> 'value' = 'ديجيتال') then
    raise exception 'FAIL 43: بيانات الطلب ما اتسجلتش صح';
  end if;
  if to_regclass('public.lab_notifications') is not null
     and not exists (select 1 from public.lab_notifications where lab_id = v_lab and kind = 'doctor_order') then
    raise notice 'تنبيه: مفيش إشعار doctor_order اتسجّل (ممكن مفيش مالك نشط بالشروط بتاعة 040)';
  end if;

  -- trial = الاستقبال مقفول
  update public.labs set plan = 'trial' where id = v_lab;
  begin
    perform public.submit_lab_page_request('chk-lab-044', repeat('y', 32), repeat('c', 32), base);
    raise exception 'FAIL 44: باقة trial قبلت طلبات';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'requests_closed' then raise exception 'FAIL 44: متوقع requests_closed لكن %', sqlerrm; end if;
  end;
  update public.labs set plan = 'basic' where id = v_lab;

  perform set_config('chk.lab', v_lab::text, true);
  perform set_config('chk.owner', v_owner::text, true);
  perform set_config('chk.tech', v_tech::text, true);
  perform set_config('chk.wt', v_wt, true);
end $$;

-- ===== صاحب المعمل =====
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('chk.owner'), 'role', 'authenticated')::text, true);

do $$
declare
  r jsonb;
  v_req uuid;
  v_other uuid;
  v_order uuid;
  n int;
begin
  r := public.get_my_lab_page_preview();
  if r is null or (r ->> 'slug') <> 'chk-lab-044' or not (r ->> 'plan_ok')::boolean then
    raise exception 'FAIL 50: المعاينة ما رجعتش صفحة المالك';
  end if;

  select count(*) into n from public.order_requests;
  if n <> 3 then raise exception 'FAIL 51: المالك شايف % طلب والمفروض 3', n; end if;

  select id into v_req from public.order_requests where patient_name = 'مريض 1';
  select id into v_other from public.order_requests where patient_name = 'مريض 2';

  begin
    perform public.accept_order_request(v_req, null, true, null, 'no-such-code', null, null, null);
    raise exception 'FAIL 52: نوع شغل غلط اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_work_type' then raise exception 'FAIL 52: متوقع bad_work_type لكن %', sqlerrm; end if;
  end;

  r := public.accept_order_request(v_req, null, true, null, current_setting('chk.wt'), null, array['12', '11'], null);
  v_order := (r ->> 'order_id')::uuid;
  if not exists (select 1 from public.orders
                  where id = v_order and source = 'doctor' and teeth = array['11', '21'] and pontics = array['12']
                    and patient_name = 'مريض 1' and notes like '%زيركون%' and notes like '%ديجيتال%') then
    raise exception 'FAIL 53: الطلب اتحوّل لـ order ناقص أو غلط';
  end if;
  if not exists (select 1 from public.order_requests where id = v_req and status = 'accepted' and order_id = v_order) then
    raise exception 'FAIL 54: حالة الطلب بعد القبول غلط';
  end if;

  begin
    perform public.accept_order_request(v_req, null, true, null, current_setting('chk.wt'), null, null, null);
    raise exception 'FAIL 55: الطلب اتقبل مرتين';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'request_not_pending' then raise exception 'FAIL 55: متوقع request_not_pending لكن %', sqlerrm; end if;
  end;

  perform public.reject_order_request(v_other, 'مش شغلنا');
  if not exists (select 1 from public.order_requests where id = v_other and status = 'rejected' and reject_reason = 'مش شغلنا') then
    raise exception 'FAIL 56: الرفض ما اتسجلش';
  end if;

  begin
    update public.order_requests set doctor_phone = '01099999999' where id = (
      select id from public.order_requests where status = 'pending_review' limit 1
    );
    raise exception 'FAIL 57: المالك عدّل بيانات طلب الدكتور';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
end $$;

-- ===== الفني =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('chk.tech'), 'role', 'authenticated')::text, true);

do $$
declare
  n int;
begin
  select count(*) into n from public.order_requests;
  if n <> 0 then raise exception 'FAIL 60: الفني شاف % طلب مباشرة (الموبايل هيظهر)', n; end if;
  if public.get_my_lab_page_preview() is not null then raise exception 'FAIL 61: الفني شاف معاينة الصفحة'; end if;
  begin
    perform public.reject_order_request(gen_random_uuid(), null);
    raise exception 'FAIL 62: الفني رفض طلب';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'forbidden' then raise exception 'FAIL 62: متوقع forbidden لكن %', sqlerrm; end if;
  end;
end $$;

-- ===== زائر (anon) =====
reset role;
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);

do $$
begin
  if public.get_public_lab_page('chk-lab-044') is null then
    raise exception 'FAIL 70: الزائر مش شايف الصفحة المنشورة';
  end if;
  begin
    perform public.submit_lab_page_request('chk-lab-044', repeat('a', 32), repeat('b', 32), '{}'::jsonb);
    raise exception 'FAIL 71: anon نادى submit_lab_page_request مباشرة';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.lab_page_payload(gen_random_uuid(), true);
    raise exception 'FAIL 72: anon نادى lab_page_payload';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.lab_public_pages;
    raise exception 'FAIL 73: anon قرا lab_public_pages';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;

select 'OK: كل فحوص 044 عدّت' as result;

rollback;
