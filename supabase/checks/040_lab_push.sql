-- فحص 040 (Web Push لطاقم المعمل): التوكنات والإشعارات والتفضيلات.
-- شغّله في SQL Editor بعد 040. بيعمل بياناته بنفسه (معملين ومستخدمين تجريبيين) جوه transaction وبيتراجع في الآخر،
-- فمفيش حاجة بتتغيّر. لو أي فحص فشل هتظهر رسالة FAIL.
--
-- بيتأكد من إن:
--  * المستخدم مايقدرش يقرا عمود token ولا يكتب في lab_push_tokens، ومايشوفش توكنات غيره.
--  * التسجيل (lab_push_register) من service_role بس، وبيحترم الحدود (10 أجهزة، 10 توكنات جديدة في الساعة).
--  * الفني ما يشوفش إشعارات المالك، والمالك ما يشوفش إشعارات الفني، ولا معمل تاني يشوف حاجة.
--  * الـ trigger بيرفض نوع خاص بالمالك لفني، ومستلم من معمل تاني، ورابط خارجي.
--  * مفيش تعديل غير read_at ولا إدخال ولا مسح من الـ API.
--  * المالك اللي اتنقلت ملكيته (بقى فني) ميشوفش إشعارات المالك القديمة.
--  * وقف الفني بيمسح توكناته، والتنضيف بيمسح القديم بس.

begin;

-- ===== التجهيز + فحوص الـ trigger والـ RPC (بصلاحية postgres) =====
do $$
declare
  v_lab_a uuid := gen_random_uuid(); v_lab_b uuid := gen_random_uuid();
  v_owner_a uuid := gen_random_uuid(); v_tech_a1 uuid := gen_random_uuid(); v_tech_a2 uuid := gen_random_uuid();
  v_tech_a3 uuid := gen_random_uuid(); v_owner_b uuid := gen_random_uuid(); v_tech_b1 uuid := gen_random_uuid();
  v_n_legacy uuid := gen_random_uuid(); v_n_tech uuid := gen_random_uuid(); v_n_digest uuid := gen_random_uuid();
  v_n_owner_pt uuid := gen_random_uuid(); v_n_ob uuid := gen_random_uuid(); v_n_old uuid := gen_random_uuid();
  v_n_skip uuid := gen_random_uuid();
  r record;
  s jsonb;
  u text;
  n int;
  i int;
begin
  insert into public.labs (id, name, plan) values (v_lab_a, 'chk push lab A', 'enterprise');
  insert into public.labs (id, name, plan) values (v_lab_b, 'chk push lab B', 'enterprise');

  insert into auth.users (id, email, aud, role) values
    (v_owner_a, 'chk-push-owner-a@example.test', 'authenticated', 'authenticated'),
    (v_tech_a1, 'chk-push-tech-a1@example.test', 'authenticated', 'authenticated'),
    (v_tech_a2, 'chk-push-tech-a2@example.test', 'authenticated', 'authenticated'),
    (v_tech_a3, 'chk-push-tech-a3@example.test', 'authenticated', 'authenticated'),
    (v_owner_b, 'chk-push-owner-b@example.test', 'authenticated', 'authenticated'),
    (v_tech_b1, 'chk-push-tech-b1@example.test', 'authenticated', 'authenticated');

  insert into public.profiles (id, lab_id, full_name, email, role, active, archived_at) values
    (v_owner_a, v_lab_a, 'مالك أ', 'chk-push-owner-a@example.test', 'owner', true, null),
    (v_tech_a1, v_lab_a, 'فني أ1', 'chk-push-tech-a1@example.test', 'technician', true, null),
    (v_tech_a2, v_lab_a, 'فني أ2', 'chk-push-tech-a2@example.test', 'technician', true, null),
    (v_tech_a3, v_lab_a, 'فني أ3 مؤرشف', 'chk-push-tech-a3@example.test', 'technician', false, now()),
    (v_owner_b, v_lab_b, 'مالك ب', 'chk-push-owner-b@example.test', 'owner', true, null),
    (v_tech_b1, v_lab_b, 'فني ب1', 'chk-push-tech-b1@example.test', 'technician', true, null);

  -- 1) إدخال قديم من الداتابيز (زي submit_order_request): من غير user_id، بيروح لمالك المعمل
  insert into public.lab_notifications (id, lab_id, kind, title, body, ref_id)
  values (v_n_legacy, v_lab_a, 'doctor_order', 'طلب جديد من صفحة المعمل', 'دكتور · مريض', gen_random_uuid());
  select user_id, url, push_state into r from public.lab_notifications where id = v_n_legacy;
  if r.user_id is distinct from v_owner_a then
    raise exception 'FAIL 1: الإشعار القديم ماراحش لمالك المعمل';
  end if;
  if r.url is distinct from '/requests' then
    raise exception 'FAIL 2: الرابط الافتراضي لطلبات الصفحة العامة مش /requests (%)', r.url;
  end if;
  if r.push_state <> 'pending' then
    raise exception 'FAIL 3: حالة الإرسال للإشعار الجديد مش pending (%)', r.push_state;
  end if;

  -- 2) نوع خاص بالمالك مايتبعتش لفني
  begin
    insert into public.lab_notifications (lab_id, user_id, kind, title)
    values (v_lab_a, v_tech_a1, 'payment_transfer', 'x');
    raise exception 'FAIL 4: نوع خاص بالمالك اتسجّل لفني';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'notification_kind_owner_only' then raise exception 'FAIL 4: خطأ غير متوقع: %', sqlerrm; end if;
  end;

  -- 3) مستلم من معمل تاني
  begin
    insert into public.lab_notifications (lab_id, user_id, kind, title)
    values (v_lab_a, v_owner_b, 'new_order', 'x');
    raise exception 'FAIL 5: إشعار اتسجّل لمستخدم من معمل تاني';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'notification_recipient_invalid' then raise exception 'FAIL 5: خطأ غير متوقع: %', sqlerrm; end if;
  end;

  -- 4) إدخالات سليمة
  insert into public.lab_notifications (id, lab_id, user_id, kind, title, url, dedupe_key) values
    (v_n_tech, v_lab_a, v_tech_a1, 'new_order', 'طلب جديد', '/orders/abc', 'k1'),
    (v_n_digest, v_lab_a, v_tech_a1, 'due_digest', 'ملخص', '/orders?status=late', 'digest:1'),
    (v_n_owner_pt, v_lab_a, v_owner_a, 'payment_transfer', 'تحويل جديد', '/payments/transfers', 'pt:1'),
    (v_n_ob, v_lab_b, v_owner_b, 'doctor_order', 'طلب لمعمل ب', '/requests', null);
  insert into public.lab_notifications (id, lab_id, user_id, kind, title, created_at)
  values (v_n_old, v_lab_a, v_tech_a1, 'new_order', 'قديم', now() - interval '91 days');

  -- 5) مستلم موقوف أو مؤرشف: بيتسجّل بس من غير push
  insert into public.lab_notifications (id, lab_id, user_id, kind, title) values (v_n_skip, v_lab_a, v_tech_a3, 'new_order', 'x');
  select push_state into r from public.lab_notifications where id = v_n_skip;
  if r.push_state <> 'skipped' then
    raise exception 'FAIL 6: إشعار لمستخدم مؤرشف حالته % والمفروض skipped', r.push_state;
  end if;

  -- 6) منع التكرار: نفس (المستخدم، المفتاح)
  begin
    insert into public.lab_notifications (lab_id, user_id, kind, title, dedupe_key)
    values (v_lab_a, v_tech_a1, 'new_order', 'مكرر', 'k1');
    raise exception 'FAIL 7: dedupe_key اتكرر لنفس المستخدم';
  exception when unique_violation then
    null;
  end;
  -- نفس المفتاح لمستخدم تاني مسموح
  insert into public.lab_notifications (lab_id, user_id, kind, title, dedupe_key)
  values (v_lab_a, v_tech_a2, 'new_order', 'نفس المفتاح لمستخدم تاني', 'k1');

  -- 7) روابط خارجية مرفوضة
  foreach u in array array['//evil.example', 'https://evil.example', '/' || chr(92) || 'evil', 'orders/1']
  loop
    begin
      insert into public.lab_notifications (lab_id, user_id, kind, title, url)
      values (v_lab_a, v_tech_a1, 'new_order', 'x', u);
      raise exception 'FAIL 8: رابط خارجي اتقبل (%)', u;
    exception when check_violation then
      null;
    end;
  end loop;

  -- 8) تسجيل التوكنات (RPC)
  s := public.lab_push_register(v_tech_a1, repeat('a', 40), 'web', 'chk-agent');
  if s->>'status' <> 'created' then
    raise exception 'FAIL 9: أول تسجيل رجّع % والمفروض created', s;
  end if;
  s := public.lab_push_register(v_tech_a1, repeat('a', 40), 'web', 'chk-agent');
  if s->>'status' <> 'unchanged' then
    raise exception 'FAIL 10: تسجيل نفس التوكن خلال 10 دقايق رجّع % والمفروض unchanged', s;
  end if;
  -- نفس الجهاز اتسجّل عليه مستخدم تاني: التوكن بينتقل
  s := public.lab_push_register(v_tech_a2, repeat('a', 40), 'web', 'chk-agent');
  if s->>'status' <> 'updated' then
    raise exception 'FAIL 11: انتقال التوكن لمستخدم تاني رجّع %', s;
  end if;
  if (select user_id from public.lab_push_tokens where token = repeat('a', 40)) <> v_tech_a2 then
    raise exception 'FAIL 12: التوكن ماانتقلش للمستخدم الجديد';
  end if;
  perform public.lab_push_register(v_tech_a1, repeat('a', 40), 'web', 'chk-agent');

  -- lab_id بييجي من البروفايل
  if (select lab_id from public.lab_push_tokens where token = repeat('a', 40)) <> v_lab_a then
    raise exception 'FAIL 13: lab_id للتوكن مش من البروفايل';
  end if;

  -- مدخلات غلط
  begin
    perform public.lab_push_register(v_tech_a1, 'short', 'web', null);
    raise exception 'FAIL 14: توكن قصير اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_token' then raise exception 'FAIL 14: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    perform public.lab_push_register(v_tech_a1, repeat('z', 40), 'desktop', null);
    raise exception 'FAIL 15: platform غلط اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_platform' then raise exception 'FAIL 15: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    perform public.lab_push_register(v_tech_a3, repeat('y', 40), 'web', null);
    raise exception 'FAIL 16: مستخدم مؤرشف سجّل توكن';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'user_inactive' then raise exception 'FAIL 16: خطأ غير متوقع: %', sqlerrm; end if;
  end;

  -- حد التسجيل: 10 توكنات جديدة في الساعة
  for i in 1..10 loop
    perform public.lab_push_register(v_owner_b, 'ob-token-' || i || '-' || repeat('x', 30), 'android', null);
  end loop;
  begin
    perform public.lab_push_register(v_owner_b, 'ob-token-11-' || repeat('x', 30), 'android', null);
    raise exception 'FAIL 17: حد التسجيل (10 في الساعة) ماشتغلش';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'rate_limited' then raise exception 'FAIL 17: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  select count(*) into n from public.lab_push_tokens where user_id = v_owner_b;
  if n <> 10 then
    raise exception 'FAIL 18: المالك ب عنده % توكن والمفروض 10', n;
  end if;

  -- توكنات المالك أ (واحد قديم هيتنضّف)
  perform public.lab_push_register(v_owner_a, repeat('c', 40), 'web', null);
  perform public.lab_push_register(v_owner_a, repeat('d', 40), 'web', null);
  update public.lab_push_tokens set last_seen_at = now() - interval '61 days' where token = repeat('d', 40);

  -- وقف مستخدم بيمسح توكناته فورًا
  perform public.lab_push_register(v_tech_a2, repeat('b', 40), 'web', null);
  update public.profiles set active = false where id = v_tech_a2;
  select count(*) into n from public.lab_push_tokens where user_id = v_tech_a2;
  if n <> 0 then
    raise exception 'FAIL 19: وقف الفني ماسحش توكناته (% باقي)', n;
  end if;
  update public.profiles set active = true where id = v_tech_a2;

  -- تفضيلات (للمالك أ عشان الفني يتأكد إنه مايشوفهاش)
  insert into public.notification_prefs (user_id, kind, push) values (v_owner_a, 'tech_status', false);

  perform set_config('chk.lab_a', v_lab_a::text, true);
  perform set_config('chk.lab_b', v_lab_b::text, true);
  perform set_config('chk.owner_a', v_owner_a::text, true);
  perform set_config('chk.tech_a1', v_tech_a1::text, true);
  perform set_config('chk.tech_a2', v_tech_a2::text, true);
  perform set_config('chk.owner_b', v_owner_b::text, true);
  perform set_config('chk.tech_b1', v_tech_b1::text, true);
  perform set_config('chk.n_legacy', v_n_legacy::text, true);
  perform set_config('chk.n_tech', v_n_tech::text, true);
  perform set_config('chk.n_owner_pt', v_n_owner_pt::text, true);
  perform set_config('chk.n_ob', v_n_ob::text, true);
  perform set_config('chk.n_old', v_n_old::text, true);
  perform set_config('chk.tok_owner_a', (select id::text from public.lab_push_tokens where token = repeat('c', 40)), true);
  perform set_config('chk.tok_tech_a1', (select id::text from public.lab_push_tokens where token = repeat('a', 40)), true);
  perform set_config('chk.tok_old', (select id::text from public.lab_push_tokens where token = repeat('d', 40)), true);
end $$;

-- ===== الفني (أ1) =====
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('chk.tech_a1'), 'role', 'authenticated')::text,
  true
);

do $$
declare
  n int;
begin
  -- التوكنات: بتاعته بس، ومن غير عمود token
  select count(*) into n from public.lab_push_tokens;
  if n <> 1 then
    raise exception 'FAIL 20: الفني شاف % توكن والمفروض توكنه هو بس', n;
  end if;
  begin
    execute 'select token from public.lab_push_tokens';
    raise exception 'FAIL 21: الفني قرا عمود token';
  exception when insufficient_privilege then
    null;
  end;
  begin
    execute 'insert into public.lab_push_tokens (user_id, lab_id, token) values (auth.uid(), current_setting(''chk.lab_a'')::uuid, repeat(''q'', 40))';
    raise exception 'FAIL 22: الفني ضاف توكن بنفسه';
  exception when insufficient_privilege then
    null;
  end;
  begin
    execute 'update public.lab_push_tokens set platform = ''ios''';
    raise exception 'FAIL 23: الفني عدّل توكن';
  exception when insufficient_privilege then
    null;
  end;

  -- مسح توكن حد تاني: صفر صفوف. مسح توكنه: صف واحد.
  delete from public.lab_push_tokens where id = current_setting('chk.tok_owner_a')::uuid;
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL 24: الفني مسح توكن المالك';
  end if;
  delete from public.lab_push_tokens where id = current_setting('chk.tok_tech_a1')::uuid;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'FAIL 25: الفني ما قدرش يمسح توكنه (% صف)', n;
  end if;

  -- مفيش دوال تسجيل أو تنضيف
  begin
    perform public.lab_push_register(auth.uid(), repeat('w', 40), 'web', null);
    raise exception 'FAIL 26: الفني نادى lab_push_register';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.lab_push_unregister(auth.uid(), repeat('a', 40));
    raise exception 'FAIL 27: الفني نادى lab_push_unregister';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.lab_push_cleanup();
    raise exception 'FAIL 28: الفني نادى lab_push_cleanup';
  exception when insufficient_privilege then
    null;
  end;

  -- الإشعارات: بتاعته بس (new_order و due_digest والقديم). مفيش إشعار مالك ولا معمل تاني ولا مستخدم تاني.
  select count(*) into n from public.lab_notifications;
  if n <> 3 then
    raise exception 'FAIL 29: الفني شاف % إشعار والمفروض 3 (بتوعه بس)', n;
  end if;
  if exists (select 1 from public.lab_notifications where user_id <> auth.uid()) then
    raise exception 'FAIL 30: الفني شاف إشعار مستخدم تاني';
  end if;
  begin
    execute 'select push_state from public.lab_notifications';
    raise exception 'FAIL 31: الفني قرا push_state';
  exception when insufficient_privilege then
    null;
  end;
  begin
    execute 'select push_error from public.lab_notifications';
    raise exception 'FAIL 32: الفني قرا push_error';
  exception when insufficient_privilege then
    null;
  end;

  -- تعديل read_at لإشعاراته بس، ومفيش أي عمود تاني
  update public.lab_notifications set read_at = now() where id = current_setting('chk.n_tech')::uuid;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'FAIL 33: الفني ما قدرش يعلّم إشعاره مقروء (% صف)', n;
  end if;
  update public.lab_notifications set read_at = now() where id = current_setting('chk.n_owner_pt')::uuid;
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL 34: الفني علّم إشعار المالك مقروء';
  end if;
  begin
    execute 'update public.lab_notifications set title = ''hacked''';
    raise exception 'FAIL 35: الفني عدّل عنوان إشعار';
  exception when insufficient_privilege then
    null;
  end;
  begin
    execute 'insert into public.lab_notifications (lab_id, user_id, kind, title) values (current_setting(''chk.lab_a'')::uuid, auth.uid(), ''new_order'', ''x'')';
    raise exception 'FAIL 36: الفني أدخل إشعار';
  exception when insufficient_privilege then
    null;
  end;
  begin
    execute 'delete from public.lab_notifications';
    raise exception 'FAIL 37: الفني مسح إشعارات';
  exception when insufficient_privilege then
    null;
  end;

  -- التفضيلات: بتاعته بس
  select count(*) into n from public.notification_prefs;
  if n <> 0 then
    raise exception 'FAIL 38: الفني شاف % تفضيل لمستخدم تاني', n;
  end if;
  insert into public.notification_prefs (user_id, kind, push) values (auth.uid(), 'due_digest', false);
  begin
    insert into public.notification_prefs (user_id, kind, push)
    values (current_setting('chk.owner_a')::uuid, 'due_digest', false);
    raise exception 'FAIL 39: الفني كتب تفضيل لمستخدم تاني';
  exception when insufficient_privilege then
    null;
  end;
  begin
    insert into public.notification_prefs (user_id, kind, push) values (auth.uid(), 'not_a_kind', false);
    raise exception 'FAIL 40: نوع تفضيل غلط اتقبل';
  exception when check_violation then
    null;
  end;
  update public.notification_prefs set push = true where kind = 'due_digest';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'FAIL 41: الفني ما قدرش يعدّل تفضيله (% صف)', n;
  end if;
end $$;

-- ===== المالك (أ) =====
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('chk.owner_a'), 'role', 'authenticated')::text,
  true
);

do $$
declare
  n int;
begin
  -- إشعارات المالك بس: الطلب العام (القديم) والتحويل. مفيش إشعارات الفنيين ولا معمل ب.
  select count(*) into n from public.lab_notifications;
  if n <> 2 then
    raise exception 'FAIL 50: المالك شاف % إشعار والمفروض 2 (بتوعه بس)', n;
  end if;
  if exists (select 1 from public.lab_notifications where user_id <> auth.uid() or lab_id <> current_setting('chk.lab_a')::uuid) then
    raise exception 'FAIL 51: المالك شاف إشعار مستخدم تاني أو معمل تاني';
  end if;

  -- مايعلّمش إشعار فني مقروء
  update public.lab_notifications set read_at = now() where id = current_setting('chk.n_tech')::uuid;
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL 52: المالك علّم إشعار فني مقروء';
  end if;
  update public.lab_notifications set read_at = now() where id = current_setting('chk.n_legacy')::uuid;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'FAIL 53: المالك ما قدرش يعلّم إشعاره مقروء (% صف)', n;
  end if;

  -- توكناته هو بس (c و d)، ومن غير عمود token
  select count(*) into n from public.lab_push_tokens;
  if n <> 2 then
    raise exception 'FAIL 54: المالك شاف % توكن والمفروض 2 (بتوعه بس)', n;
  end if;
  begin
    execute 'select token from public.lab_push_tokens';
    raise exception 'FAIL 55: المالك قرا عمود token';
  exception when insufficient_privilege then
    null;
  end;

  -- تفضيلات المالك بتاعته بس (واحد اتعمل في التجهيز)
  select count(*) into n from public.notification_prefs;
  if n <> 1 then
    raise exception 'FAIL 56: المالك شاف % تفضيل والمفروض 1', n;
  end if;
end $$;

-- ===== المالك (ب): معمل تاني ما يشوفش حاجة من معمل أ =====
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('chk.owner_b'), 'role', 'authenticated')::text,
  true
);

do $$
declare
  n int;
begin
  select count(*) into n from public.lab_notifications;
  if n <> 1 then
    raise exception 'FAIL 60: مالك معمل ب شاف % إشعار والمفروض 1', n;
  end if;
  select count(*) into n from public.lab_push_tokens where lab_id = current_setting('chk.lab_a')::uuid;
  if n <> 0 then
    raise exception 'FAIL 61: مالك معمل ب شاف % توكن من معمل أ', n;
  end if;
  select count(*) into n from public.lab_push_tokens;
  if n <> 10 then
    raise exception 'FAIL 62: مالك معمل ب شاف % توكن والمفروض 10', n;
  end if;
end $$;

-- ===== مالك اتنقلت ملكيته (بقى فني): إشعارات المالك القديمة تتقفل عليه =====
reset role;
-- نمسح هوية الجلسة الأخيرة: التعديل ده بيحصل من السيرفر (auth.uid() = null)
select set_config('request.jwt.claims', '', true);
update public.profiles set role = 'technician' where id = current_setting('chk.owner_a')::uuid;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('chk.owner_a'), 'role', 'authenticated')::text,
  true
);

do $$
declare
  n int;
begin
  select count(*) into n from public.lab_notifications;
  if n <> 0 then
    raise exception 'FAIL 70: مالك سابق (بقى فني) لسه شايف % إشعار من إشعارات المالك', n;
  end if;
end $$;

-- ===== مستخدم غير مسجّل =====
reset role;
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);

do $$
declare
  t text;
begin
  foreach t in array array['lab_push_tokens', 'lab_notifications', 'notification_prefs'] loop
    begin
      execute format('select count(*) from public.%I', t);
      raise exception 'FAIL 80: anon قرا %', t;
    exception when insufficient_privilege then
      null;
    end;
  end loop;
  begin
    perform public.lab_push_register(gen_random_uuid(), repeat('v', 40), 'web', null);
    raise exception 'FAIL 81: anon نادى lab_push_register';
  exception when insufficient_privilege then
    null;
  end;
end $$;

-- ===== service_role (السيرفر) =====
reset role;
set local role service_role;
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

do $$
declare
  s jsonb;
  n int;
begin
  -- السيرفر يقرا التوكن عشان يبعت
  perform token from public.lab_push_tokens limit 1;

  s := public.lab_push_register(current_setting('chk.tech_b1')::uuid, repeat('t', 40), 'ios', 'chk-agent');
  if s->>'status' <> 'created' then
    raise exception 'FAIL 90: service_role ما قدرش يسجّل توكن (%)', s;
  end if;

  -- unregister بيمسح توكن المستخدم نفسه بس
  n := public.lab_push_unregister(current_setting('chk.owner_b')::uuid, repeat('c', 40));
  if n <> 0 then
    raise exception 'FAIL 91: unregister مسح توكن مستخدم تاني';
  end if;
  n := public.lab_push_unregister(current_setting('chk.owner_a')::uuid, repeat('c', 40));
  if n <> 1 then
    raise exception 'FAIL 92: unregister ما مسحش توكن المستخدم نفسه (% صف)', n;
  end if;

  -- التنضيف: القديم بس
  s := public.lab_push_cleanup();
  if (s->>'tokens')::int < 1 or (s->>'notifications')::int < 1 then
    raise exception 'FAIL 93: التنضيف ماسحش القديم (%)', s;
  end if;
  if exists (select 1 from public.lab_push_tokens where id = current_setting('chk.tok_old')::uuid) then
    raise exception 'FAIL 94: التوكن القديم لسه موجود';
  end if;
  if exists (select 1 from public.lab_notifications where id = current_setting('chk.n_old')::uuid) then
    raise exception 'FAIL 95: الإشعار القديم لسه موجود';
  end if;
  if not exists (select 1 from public.lab_notifications where id = current_setting('chk.n_tech')::uuid) then
    raise exception 'FAIL 96: التنضيف مسح إشعار حديث';
  end if;
  if not exists (select 1 from public.lab_push_tokens where user_id = current_setting('chk.tech_b1')::uuid) then
    raise exception 'FAIL 97: التنضيف مسح توكن حديث';
  end if;
end $$;

reset role;

select 'OK: كل فحوص 040 عدّت' as result;

rollback;
