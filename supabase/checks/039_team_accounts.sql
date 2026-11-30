-- فحص 039 (حسابات الفريق): الفني ميقدرش يغيّر باسورد/حالة/دور حد، ولا يشوف الأسعار والفلوس،
-- والمالك ميقدرش يلمس فني في معمل تاني.
-- شغّله في SQL Editor بعد 039. بيعمل بياناته بنفسه (معملين وفنيين تجريبيين) جوه transaction وبيتراجع في الآخر،
-- فمفيش حاجة بتتغيّر ومحتاج مفيش بيانات سابقة. لو أي فحص فشل هتظهر رسالة FAIL.
--
-- ملاحظة: تغيير الباسورد نفسه بيتم عبر Auth API من السيرفر (مش SQL)، فمش بيتفحص هنا:
--   الفني ما عندوش أي مسار لتغيير باسورد حد تاني (مفيش RPC ولا policy، والمفتاح على السيرفر)،
--   وده متغطي باختبارات vitest (team-service.test.ts و team-static.test.ts).
-- وفحص 033 القديم (FAIL 9) لسه بيعدّي: المالك بيقدر يعدّل بيانات فنيه (غير الدور والحالة).

begin;


do $$
declare
  v_lab_a uuid; v_lab_b uuid; v_owner_a uuid; v_tech_a1 uuid; v_tech_a2 uuid; v_tech_a3 uuid;
  v_owner_b uuid; v_tech_b1 uuid; v_doc_a uuid; v_doc_b uuid;
  v_order uuid;
begin
  -- كل الـ ids بتتولّد قبل الإدخال (من غير returning into) عشان نتجنّب مشاكل الـ parser
  v_lab_a := gen_random_uuid(); v_lab_b := gen_random_uuid();
  v_doc_a := gen_random_uuid(); v_doc_b := gen_random_uuid();
  v_order := gen_random_uuid();

  insert into public.labs (id, name, plan) values (v_lab_a, 'chk lab A', 'enterprise');
  insert into public.labs (id, name, plan) values (v_lab_b, 'chk lab B', 'enterprise');

  v_owner_a := gen_random_uuid(); v_tech_a1 := gen_random_uuid(); v_tech_a2 := gen_random_uuid(); v_tech_a3 := gen_random_uuid();
  v_owner_b := gen_random_uuid(); v_tech_b1 := gen_random_uuid();

  insert into auth.users (id, email, aud, role) values
    (v_owner_a, 'chk-owner-a@example.test', 'authenticated', 'authenticated'),
    (v_tech_a1, 'chk-tech-a1@example.test', 'authenticated', 'authenticated'),
    (v_tech_a2, 'chk-tech-a2@example.test', 'authenticated', 'authenticated'),
    (v_tech_a3, 'chk-tech-a3@example.test', 'authenticated', 'authenticated'),
    (v_owner_b, 'chk-owner-b@example.test', 'authenticated', 'authenticated'),
    (v_tech_b1, 'chk-tech-b1@example.test', 'authenticated', 'authenticated');

  insert into public.profiles (id, lab_id, full_name, email, role, active, archived_at) values
    (v_owner_a, v_lab_a, 'مالك أ', 'chk-owner-a@example.test', 'owner', true, null),
    (v_tech_a1, v_lab_a, 'فني أ1', 'chk-tech-a1@example.test', 'technician', true, null),
    (v_tech_a2, v_lab_a, 'فني أ2', 'chk-tech-a2@example.test', 'technician', true, null),
    (v_tech_a3, v_lab_a, 'فني أ3 مؤرشف', 'chk-tech-a3@example.test', 'technician', false, now()),
    (v_owner_b, v_lab_b, 'مالك ب', 'chk-owner-b@example.test', 'owner', true, null),
    (v_tech_b1, v_lab_b, 'فني ب1', 'chk-tech-b1@example.test', 'technician', true, null);

  insert into public.doctors (id, lab_id, name, phone) values (v_doc_a, v_lab_a, 'دكتور أ', '01000000001');
  insert into public.doctors (id, lab_id, name, phone) values (v_doc_b, v_lab_b, 'دكتور ب', '01000000002');

  insert into public.payments (lab_id, doctor_id, amount, method) values
    (v_lab_a, v_doc_a, 500, 'cash'),
    (v_lab_b, v_doc_b, 700, 'cash');

  -- تسعير طلب (لو إدخال طلب تجريبي اتعمل). لو فشل، فحص التسعير بيتخطى.
  begin
    insert into public.orders (id, lab_id, doctor_id, patient_name, procedure_code, teeth, due_date)
    values (v_order, v_lab_a, v_doc_a, 'مريض تجريبي', coalesce((select code from public.catalog_items limit 1), 'crown'), array['11'], current_date + 3);
    insert into public.order_pricing (order_id, lab_id, unit_price, total_price)
    values (v_order, v_lab_a, 100, 100)
    on conflict (order_id) do update set unit_price = 100, total_price = 100;
  exception when others then
    raise notice 'مقدرناش نعمل طلب تجريبي (%). فحص order_pricing بيتخطى.', sqlerrm;
  end;

    perform set_config('chk.lab_a', v_lab_a::text, true);
  perform set_config('chk.lab_b', v_lab_b::text, true);
  perform set_config('chk.owner_a', v_owner_a::text, true);
  perform set_config('chk.tech_a1', v_tech_a1::text, true);
  perform set_config('chk.tech_a2', v_tech_a2::text, true);
  perform set_config('chk.tech_a3', v_tech_a3::text, true);
  perform set_config('chk.owner_b', v_owner_b::text, true);
  perform set_config('chk.tech_b1', v_tech_b1::text, true);
  perform set_config('chk.doc_a', v_doc_a::text, true);
  perform set_config('chk.doc_b', v_doc_b::text, true);
end $$;

-- ===== الفني (أ1) =====
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('chk.tech_a1'), 'role', 'authenticated')::text,
  true
);

do $$
declare
  c record;
  n int;
  t text;
begin
  select current_setting('chk.lab_a')::uuid as lab_a, current_setting('chk.lab_b')::uuid as lab_b, current_setting('chk.owner_a')::uuid as owner_a, current_setting('chk.tech_a1')::uuid as tech_a1, current_setting('chk.tech_a2')::uuid as tech_a2, current_setting('chk.tech_a3')::uuid as tech_a3, current_setting('chk.owner_b')::uuid as owner_b, current_setting('chk.tech_b1')::uuid as tech_b1, current_setting('chk.doc_a')::uuid as doc_a, current_setting('chk.doc_b')::uuid as doc_b into c;

  if public.is_owner() then
    raise exception 'FAIL 1: is_owner() رجعت صح للفني';
  end if;

  select count(*) into n from public.team_members();
  if n <> 0 then
    raise exception 'FAIL 2: الفني شاف % من لوحة الفريق', n;
  end if;

  -- مفيش تغيير للدور أو الحالة أو المعمل أو الإيميل من الـ API، حتى على نفسه
  begin
    update public.profiles set role = 'owner' where id = c.tech_a1;
    raise exception 'FAIL 3: الفني غيّر دوره';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'team_changes_server_only' then raise exception 'FAIL 3: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    update public.profiles set active = false where id = c.tech_a1;
    raise exception 'FAIL 4: الفني غيّر حالته';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'team_changes_server_only' then raise exception 'FAIL 4: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    update public.profiles set lab_id = c.lab_b where id = c.tech_a1;
    raise exception 'FAIL 5: الفني نقل نفسه لمعمل تاني';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'team_changes_server_only' then raise exception 'FAIL 5: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    update public.profiles set email = 'someone-else@example.test' where id = c.tech_a1;
    raise exception 'FAIL 6: الفني غيّر إيميله';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'team_changes_server_only' then raise exception 'FAIL 6: خطأ غير متوقع: %', sqlerrm; end if;
  end;

  -- ملفات الناس التانية (مالك المعمل وفني زميل وفنيين المعمل التاني): مفيش تعديل ولا مسح
  update public.profiles set full_name = 'تغيير' where id <> c.tech_a1;
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL 7: الفني عدّل % ملف مستخدم تاني', n;
  end if;

  begin
    delete from public.profiles where id <> c.tech_a1;
    get diagnostics n = row_count;
    if n <> 0 then
      raise exception 'FAIL 8: الفني مسح % مستخدم', n;
    end if;
  exception when insufficient_privilege then
    null;
  end;

  select count(*) into n from public.profiles where lab_id = c.lab_b;
  if n <> 0 then
    raise exception 'FAIL 9: الفني شاف % مستخدم من معمل تاني', n;
  end if;

  -- مفيش أي دالة يقدر يستخدمها لفصل جلسات حد أو نقل ملكية
  begin
    perform public.team_revoke_sessions(c.owner_a);
    raise exception 'FAIL 10: الفني قدر ينادي team_revoke_sessions';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.platform_change_lab_owner(c.lab_a, c.tech_a1);
    raise exception 'FAIL 11: الفني قدر ينقل ملكية المعمل';
  exception when insufficient_privilege then
    null;
  end;

  begin
    execute 'select count(*) from public.audit_log';
    raise exception 'FAIL 12: الفني قرا audit_log';
  exception when insufficient_privilege then
    null;
  end;

  -- الأسعار والفلوس والدكاترة: ولا صف
  foreach t in array array['payments', 'order_pricing', 'payment_claims', 'lab_payment_methods', 'work_type_pricing', 'doctor_prices', 'doctors'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I', t) into n;
      if n <> 0 then
        raise exception 'FAIL 13: الفني شاف % صف من %', n, t;
      end if;
    end if;
  end loop;

  -- لكن يقدر يعدّل اسمه هو
  update public.profiles set full_name = 'فني أ1 معدّل' where id = c.tech_a1;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'FAIL 14: الفني ميقدرش يعدّل اسمه (% صف)', n;
  end if;
end $$;

-- ===== صاحب المعمل (أ) =====
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('chk.owner_a'), 'role', 'authenticated')::text,
  true
);

do $$
declare
  c record;
  n int;
begin
  select current_setting('chk.lab_a')::uuid as lab_a, current_setting('chk.lab_b')::uuid as lab_b, current_setting('chk.owner_a')::uuid as owner_a, current_setting('chk.tech_a1')::uuid as tech_a1, current_setting('chk.tech_a2')::uuid as tech_a2, current_setting('chk.tech_a3')::uuid as tech_a3, current_setting('chk.owner_b')::uuid as owner_b, current_setting('chk.tech_b1')::uuid as tech_b1, current_setting('chk.doc_a')::uuid as doc_a, current_setting('chk.doc_b')::uuid as doc_b into c;

  if not public.is_owner() then
    raise exception 'FAIL 20: is_owner() رجعت غلط لصاحب المعمل';
  end if;

  -- لوحة الفريق: معمله بس، من غير المؤرشفين
  select count(*) into n from public.team_members();
  if n <> 3 then
    raise exception 'FAIL 21: لوحة الفريق رجّعت % والمفروض 3 (المالك وفنيين من غير المؤرشف)', n;
  end if;
  if exists (select 1 from public.team_members() where id in (c.owner_b, c.tech_b1, c.tech_a3)) then
    raise exception 'FAIL 22: لوحة الفريق فيها حد من معمل تاني أو مؤرشف';
  end if;

  -- معمل تاني: مفيش رؤية ولا تعديل ولا مسح
  select count(*) into n from public.profiles where lab_id = c.lab_b;
  if n <> 0 then
    raise exception 'FAIL 23: المالك شاف % مستخدم من معمل تاني', n;
  end if;

  update public.profiles set full_name = 'تغيير' where lab_id = c.lab_b;
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL 24: المالك عدّل % مستخدم في معمل تاني', n;
  end if;

  begin
    update public.profiles set active = false, role = 'owner' where id = c.tech_b1;
    get diagnostics n = row_count;
    if n <> 0 then
      raise exception 'FAIL 25: المالك غيّر حالة أو دور فني في معمل تاني';
    end if;
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    -- الـ trigger أو الـ RLS رفضوا: ده المطلوب
    null;
  end;

  begin
    delete from public.profiles where lab_id = c.lab_b;
    get diagnostics n = row_count;
    if n <> 0 then
      raise exception 'FAIL 26: المالك مسح % مستخدم من معمل تاني', n;
    end if;
  exception when insufficient_privilege then
    null;
  end;

  -- فنيه: مفيش ترقية ولا إيقاف ولا مسح من الـ API (كله من السيرفر)
  begin
    update public.profiles set role = 'owner' where id = c.tech_a1;
    raise exception 'FAIL 27: المالك رقّى فني لمالك من الـ API';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'team_changes_server_only' then raise exception 'FAIL 27: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    update public.profiles set active = false where id = c.tech_a1;
    raise exception 'FAIL 28: المالك أوقف فني من الـ API';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'team_changes_server_only' then raise exception 'FAIL 28: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    delete from public.profiles where id = c.tech_a1;
    get diagnostics n = row_count;
    if n <> 0 then
      raise exception 'FAIL 29: المالك مسح فني من الـ API';
    end if;
  exception when insufficient_privilege then
    null;
  end;

  -- لسه يقدر يعدّل اسم فنيه
  update public.profiles set full_name = 'فني أ2 معدّل' where id = c.tech_a2;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'FAIL 30: المالك ميقدرش يعدّل اسم فنيه (% صف)', n;
  end if;

  begin
    perform public.team_revoke_sessions(c.tech_a1);
    raise exception 'FAIL 31: المالك قدر ينادي team_revoke_sessions من الـ API';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.platform_change_lab_owner(c.lab_a, c.tech_a1);
    raise exception 'FAIL 32: المالك قدر ينقل ملكية المعمل';
  exception when insufficient_privilege then
    null;
  end;

  begin
    execute 'select count(*) from public.audit_log';
    raise exception 'FAIL 33: المالك قرا audit_log';
  exception when insufficient_privilege then
    null;
  end;

  -- فلوس معمله بس
  select count(*) into n from public.payments;
  if n <> 1 then
    raise exception 'FAIL 34: المالك شاف % دفعة والمفروض 1 (معمله بس)', n;
  end if;
  if exists (select 1 from public.payments where lab_id = c.lab_b) then
    raise exception 'FAIL 35: المالك شاف فلوس معمل تاني';
  end if;
end $$;

-- ===== السيرفر (service role): الطريق الوحيد لإدارة الفريق ونقل الملكية =====
reset role;
set local role service_role;
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

do $$
declare
  c record;
  n int;
begin
  select current_setting('chk.lab_a')::uuid as lab_a, current_setting('chk.lab_b')::uuid as lab_b, current_setting('chk.owner_a')::uuid as owner_a, current_setting('chk.tech_a1')::uuid as tech_a1, current_setting('chk.tech_a2')::uuid as tech_a2, current_setting('chk.tech_a3')::uuid as tech_a3, current_setting('chk.owner_b')::uuid as owner_b, current_setting('chk.tech_b1')::uuid as tech_b1, current_setting('chk.doc_a')::uuid as doc_a, current_setting('chk.doc_b')::uuid as doc_b into c;

  update public.profiles set active = false where id = c.tech_a2;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'FAIL 40: السيرفر ميقدرش يوقف فني (% صف)', n;
  end if;
  update public.profiles set active = true where id = c.tech_a2;

  perform public.team_revoke_sessions(c.tech_a2);

  -- نقل الملكية لفني من معمل تاني أو مؤرشف: مرفوض
  begin
    perform public.platform_change_lab_owner(c.lab_a, c.tech_b1);
    raise exception 'FAIL 41: نقل الملكية قبل فني من معمل تاني';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'new_owner_invalid' then raise exception 'FAIL 41: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    perform public.platform_change_lab_owner(c.lab_a, c.tech_a3);
    raise exception 'FAIL 42: نقل الملكية قبل فني مؤرشف';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'new_owner_invalid' then raise exception 'FAIL 42: خطأ غير متوقع: %', sqlerrm; end if;
  end;

  -- نقل صح: مالك واحد بس، والمعمل التاني ميتأثرش
  perform public.platform_change_lab_owner(c.lab_a, c.tech_a1);
  select count(*) into n from public.profiles where lab_id = c.lab_a and role = 'owner';
  if n <> 1 then
    raise exception 'FAIL 43: بعد النقل فيه % مالك والمفروض 1', n;
  end if;
  if (select role from public.profiles where id = c.tech_a1) <> 'owner'
     or (select role from public.profiles where id = c.owner_a) <> 'technician' then
    raise exception 'FAIL 44: التبديل مجاش صح';
  end if;
  if (select role from public.profiles where id = c.owner_b) <> 'owner' then
    raise exception 'FAIL 45: نقل الملكية أثّر على معمل تاني';
  end if;
end $$;

select 'كل الفحوصات عدّت' as result;

rollback;
