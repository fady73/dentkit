-- فحص 046: متابعة طلب الدكتور + الإشارة اللحظية لطلبات الدكاترة.
-- شغّله في SQL Editor بعد 046. بيعمل معمل تجريبي جوه transaction وبيتراجع في الآخر، فمفيش حاجة بتتغيّر.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع "OK: كل فحوص 046 عدّت".

begin;

-- ===== الهيكل والصلاحيات =====
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'order_requests'
                    and column_name = 'track_token' and is_nullable = 'NO') then
    raise exception 'FAIL 1: عمود track_token ناقص أو بيقبل null';
  end if;
  if exists (select 1 from public.order_requests where track_token !~ '^[a-f0-9]{64}$') then
    raise exception 'FAIL 2: فيه طلب توكنه مش بالشكل الصح';
  end if;
  if to_regclass('public.order_requests_track_token_key') is null then
    raise exception 'FAIL 3: مفيش unique index على track_token';
  end if;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array['request_track_misses', 'lab_request_pings'] loop
    if not exists (select 1 from pg_class where oid = ('public.' || t)::regclass and relrowsecurity) then
      raise exception 'FAIL 4: RLS مش مفعّل على %', t;
    end if;
    if exists (select 1 from information_schema.role_table_grants
                where table_schema = 'public' and table_name = t and grantee = 'anon') then
      raise exception 'FAIL 5: anon ليه صلاحيات على %', t;
    end if;
  end loop;
  if exists (select 1 from information_schema.role_table_grants
              where table_schema = 'public' and table_name in ('request_track_misses', 'lab_request_pings')
                and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')) then
    raise exception 'FAIL 6: authenticated يقدر يكتب في جداول المتابعة';
  end if;
  if exists (select 1 from information_schema.role_table_grants
              where table_schema = 'public' and table_name = 'request_track_misses' and grantee = 'authenticated') then
    raise exception 'FAIL 7: authenticated يقدر يقرا سجل المحاولات';
  end if;

  if has_function_privilege('anon', 'public.get_request_tracking(text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.get_request_tracking(text,text)', 'execute')
     or not has_function_privilege('service_role', 'public.get_request_tracking(text,text)', 'execute') then
    raise exception 'FAIL 8: get_request_tracking لازم تكون لـ service_role بس';
  end if;
  if not exists (select 1 from pg_proc
                  where oid = 'public.get_request_tracking(text,text)'::regprocedure and prosecdef
                    and array_to_string(proconfig, ',') like '%search_path=public%') then
    raise exception 'FAIL 9: get_request_tracking لازم تكون SECURITY DEFINER و search_path ثابت';
  end if;

  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lab_request_pings') then
    raise exception 'FAIL 10: lab_request_pings مش في publication الـ Realtime';
  end if;
end $$;

-- ===== معمل تجريبي =====
do $$
declare
  v_lab uuid := gen_random_uuid();
  v_other_lab uuid := gen_random_uuid();
  v_owner uuid := gen_random_uuid();
  v_tech uuid := gen_random_uuid();
  v_wt text := 'chk_crown_046';
  ip text := repeat('a', 32);
  base jsonb;
  created jsonb;
  v_req uuid;
  v_token text;
  r jsonb;
  k text;
  i int;
begin
  insert into public.labs (id, name, plan) values (v_lab, 'معمل فحص 046', 'basic');
  insert into public.labs (id, name, plan) values (v_other_lab, 'معمل تاني 046', 'basic');
  insert into public.work_types (lab_id, code, name) values (v_lab, v_wt, 'تاج تجربة');
  insert into auth.users (id, email, aud, role) values
    (v_owner, 'chk-046-owner@example.test', 'authenticated', 'authenticated'),
    (v_tech, 'chk-046-tech@example.test', 'authenticated', 'authenticated');
  insert into public.profiles (id, lab_id, full_name, email, role, active) values
    (v_owner, v_lab, 'مالك فحص', 'chk-046-owner@example.test', 'owner', true),
    (v_tech, v_lab, 'فني فحص', 'chk-046-tech@example.test', 'technician', true);

  insert into public.lab_public_pages (lab_id, slug, is_published, accept_requests, theme, services, whatsapp_phone)
  values (v_lab, 'chk-lab-046', true, true, 'rose',
          '[{"id":"s1","name":"زيركون","price_from":900,"show_price":false}]'::jsonb, '01011112222');

  base := jsonb_build_object(
    'doctor_name', 'د. فحص', 'doctor_phone', '01012345678', 'patient_name', 'مريض سري',
    'services', jsonb_build_array('s1'), 'teeth', jsonb_build_array('11', '21'), 'shade', 'A2',
    'notes', 'ملاحظة الدكتور'
  );
  created := public.submit_lab_page_request('chk-lab-046', ip, repeat('b', 32), base);
  v_req := (created ->> 'id')::uuid;
  select track_token into v_token from public.order_requests where id = v_req;
  if v_token is null or v_token !~ '^[a-f0-9]{64}$' then
    raise exception 'FAIL 20: الطلب الجديد ماخدش توكن متابعة';
  end if;
  if v_token = (created ->> 'ref') then
    raise exception 'FAIL 21: التوكن هو الرقم المرجعي';
  end if;

  -- الإشارة اتسجلت مع الطلب الجديد
  if not exists (select 1 from public.lab_request_pings where lab_id = v_lab and kind = 'new') then
    raise exception 'FAIL 22: مفيش إشارة "new" بعد الطلب الجديد';
  end if;

  -- المتابعة: حقول مختارة بس
  r := public.get_request_tracking(v_token, ip);
  if r is null or r ->> 'status' <> 'pending_review' then
    raise exception 'FAIL 23: المتابعة ما رجعتش الطلب المعلّق';
  end if;
  for k in select jsonb_object_keys(r) loop
    if k not in ('status', 'ref', 'doctor_name', 'services', 'teeth', 'shade', 'due_date', 'notes', 'files_count',
                 'created_at', 'reviewed_at', 'expires_at', 'reject_reason', 'lab', 'order') then
      raise exception 'FAIL 24: حقل غير مسموح في المتابعة: %', k;
    end if;
  end loop;
  for k in select jsonb_object_keys(r -> 'lab') loop
    if k not in ('name', 'theme', 'logo_path', 'whatsapp', 'phone', 'slug') then
      raise exception 'FAIL 25: حقل غير مسموح في بيانات المعمل: %', k;
    end if;
  end loop;
  if r::text like '%01012345678%' or r::text like '%مريض سري%' or r::text like '%' || v_lab::text || '%'
     or r::text like '%' || v_req::text || '%' or r::text like '%' || v_token || '%' or r ? 'price' then
    raise exception 'FAIL 26: بيانات داخلية (موبايل/مريض/معرّفات/توكن/سعر) ظاهرة في المتابعة';
  end if;
  if r -> 'lab' ->> 'slug' <> 'chk-lab-046' or r -> 'lab' ->> 'theme' <> 'rose' then
    raise exception 'FAIL 27: هوية المعمل في المتابعة غلط';
  end if;

  -- توكن غلط أو بشكل غلط = null ومحاولة متسجلة
  if public.get_request_tracking(repeat('0', 64), ip) is not null
     or public.get_request_tracking('abc', ip) is not null
     or public.get_request_tracking(upper(v_token), ip) is not null then
    raise exception 'FAIL 28: توكن غلط رجّع بيانات';
  end if;
  if (select count(*) from public.request_track_misses where ip_hash = ip) < 3 then
    raise exception 'FAIL 29: المحاولات الغلط ما اتسجلتش';
  end if;

  -- الحد: بعد 30 محاولة غلط حتى التوكن الصح بيترفض لنفس الـ IP، ومن IP تاني شغّال
  for i in 1..30 loop
    perform public.get_request_tracking(repeat('f', 64), repeat('c', 32));
  end loop;
  if public.get_request_tracking(v_token, repeat('c', 32)) ->> 'error' is distinct from 'rate_limited' then
    raise exception 'FAIL 30: الحد على المحاولات الغلط مش شغّال';
  end if;
  if public.get_request_tracking(v_token, repeat('d', 32)) ->> 'status' <> 'pending_review' then
    raise exception 'FAIL 31: الحد قفل IP تاني';
  end if;

  begin
    perform public.get_request_tracking(v_token, 'short');
    raise exception 'FAIL 32: hash قصير اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_request' then raise exception 'FAIL 32: متوقع bad_request لكن %', sqlerrm; end if;
  end;

  -- المعمل الموقوف: المتابعة مش شغّالة
  update public.labs set suspended_at = now() where id = v_lab;
  if public.get_request_tracking(v_token, repeat('e', 32)) is not null then
    raise exception 'FAIL 33: معمل موقوف متابعته شغّالة';
  end if;
  update public.labs set suspended_at = null where id = v_lab;

  perform set_config('chk.lab', v_lab::text, true);
  perform set_config('chk.other_lab', v_other_lab::text, true);
  perform set_config('chk.owner', v_owner::text, true);
  perform set_config('chk.tech', v_tech::text, true);
  perform set_config('chk.wt', v_wt, true);
  perform set_config('chk.req', v_req::text, true);
  perform set_config('chk.token', v_token, true);
end $$;

-- ===== صاحب المعمل: بيقرا التوكن ومايقدرش يغيّره، والقبول بيحرّك الإشارة =====
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('chk.owner'), 'role', 'authenticated')::text, true);

do $$
declare
  v_token text;
  r jsonb;
begin
  select track_token into v_token from public.order_requests where id = current_setting('chk.req')::uuid;
  if v_token is distinct from current_setting('chk.token') then
    raise exception 'FAIL 40: المالك مش شايف توكن المتابعة (محتاجه لرسالة الواتساب)';
  end if;
  begin
    update public.order_requests set track_token = repeat('1', 64) where id = current_setting('chk.req')::uuid;
    raise exception 'FAIL 41: المالك غيّر توكن المتابعة';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  if not exists (select 1 from public.lab_request_pings where lab_id = current_setting('chk.lab')::uuid) then
    raise exception 'FAIL 42: المالك مش شايف إشارة معمله';
  end if;

  r := public.accept_order_request(current_setting('chk.req')::uuid, null, true, null, current_setting('chk.wt'),
                                   null, null, current_date + 7);
  if r ->> 'order_id' is null then raise exception 'FAIL 43: القبول ما رجّعش order'; end if;
end $$;

-- ===== الفني: بيستقبل الإشارة بس، ومايشوفش الطلبات ولا التوكن =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('chk.tech'), 'role', 'authenticated')::text, true);

do $$
begin
  if not exists (select 1 from public.lab_request_pings where lab_id = current_setting('chk.lab')::uuid and kind = 'reviewed') then
    raise exception 'FAIL 50: الفني مش شايف إشارة "reviewed" بعد القبول';
  end if;
  if exists (select 1 from public.order_requests) then
    raise exception 'FAIL 51: الفني بيقرا order_requests مباشرة (الموبايل والتوكن هيظهروا)';
  end if;
  insert into public.lab_request_pings (lab_id) values (current_setting('chk.other_lab')::uuid);
  raise exception 'FAIL 52: الفني كتب في lab_request_pings';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
end $$;

-- ===== بعد القبول: المتابعة بتسلّم لتتبع الطلب الحقيقي من غير توكناته =====
reset role;

do $$
declare
  r jsonb;
begin
  r := public.get_request_tracking(current_setting('chk.token'), repeat('9', 32));
  if r ->> 'status' <> 'accepted' or r -> 'order' is null or jsonb_typeof(r -> 'order') <> 'object' then
    raise exception 'FAIL 60: المتابعة بعد القبول ما رجعتش الطلب الحقيقي';
  end if;
  if (r -> 'order' ->> 'number') is null or r -> 'order' ->> 'status' <> 'receive' then
    raise exception 'FAIL 61: بيانات الطلب الحقيقي ناقصة';
  end if;
  if r::text ilike '%track_token%' or r::text ilike '%portal_token%'
     or r::text like '%' || (select track_token from public.orders where id = (
          select order_id from public.order_requests where id = current_setting('chk.req')::uuid)) || '%' then
    raise exception 'FAIL 62: توكن الطلب الحقيقي أو بوابة الدكتور ظاهر في متابعة الطلب';
  end if;
  if exists (select 1 from jsonb_object_keys(r -> 'order') k
              where k not in ('number', 'status', 'cancelled', 'procedure', 'teeth', 'shade', 'received_on',
                              'due_date', 'delivered_on', 'events')) then
    raise exception 'FAIL 63: حقل غير مسموح في بيانات الطلب الحقيقي';
  end if;
end $$;

-- ===== زائر (anon) =====
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);

do $$
begin
  begin
    perform public.get_request_tracking(current_setting('chk.token'), repeat('a', 32));
    raise exception 'FAIL 70: anon نادى get_request_tracking مباشرة';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.lab_request_pings;
    raise exception 'FAIL 71: anon قرا lab_request_pings';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.request_track_misses;
    raise exception 'FAIL 72: anon قرا سجل المحاولات';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;

select 'OK: كل فحوص 046 عدّت' as result;

rollback;
