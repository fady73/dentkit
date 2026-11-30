-- فحص 041 (رصيد الدكتور الدائن ورد المبلغ).
-- شغّله في SQL Editor بعد 041. بيعمل بياناته بنفسه جوه transaction وبيتراجع في الآخر، فمفيش حاجة بتتغيّر.
-- لو أي فحص فشل هتظهر رسالة FAIL.
--
-- بيتأكد من إن:
--  * الدفعة موجبة والرد سالب، ومفيش خلط بينهم (check constraint).
--  * doctor_balance بيحسب: الطلبات المسلّمة (من غير الملغي) - كل الدفعات (ناقص الرد).
--  * الرد مايعدّيش الرصيد الدائن، ومفيش رد لو مفيش رصيد، وبيتقفل على القيم الغلط.
--  * الفني مايقدرش يشوف الرصيد ولا يرد مبلغ، ومعمل تاني مايلمسش دكتور معمل أ، وanon ملوش وصول.
--  * ملحوظة: لو ما اتعملش طلب تجريبي (ظهرت رسالة NOTICE) فحوص الطلبات بتتخطى والباقي بيتفحص برضو.

begin;

do $$
declare
  v_lab_a uuid := gen_random_uuid(); v_lab_b uuid := gen_random_uuid();
  v_owner_a uuid := gen_random_uuid(); v_tech_a uuid := gen_random_uuid(); v_owner_b uuid := gen_random_uuid();
  v_doc_a uuid := gen_random_uuid(); v_doc_b uuid := gen_random_uuid();
  v_order uuid := gen_random_uuid(); v_cancelled uuid := gen_random_uuid();
  v_order_ok text := '0';
begin
  insert into public.labs (id, name, plan) values (v_lab_a, 'chk refund lab A', 'enterprise');
  insert into public.labs (id, name, plan) values (v_lab_b, 'chk refund lab B', 'enterprise');

  insert into auth.users (id, email, aud, role) values
    (v_owner_a, 'chk-refund-owner-a@example.test', 'authenticated', 'authenticated'),
    (v_tech_a, 'chk-refund-tech-a@example.test', 'authenticated', 'authenticated'),
    (v_owner_b, 'chk-refund-owner-b@example.test', 'authenticated', 'authenticated');

  insert into public.profiles (id, lab_id, full_name, email, role, active) values
    (v_owner_a, v_lab_a, 'مالك أ', 'chk-refund-owner-a@example.test', 'owner', true),
    (v_tech_a, v_lab_a, 'فني أ', 'chk-refund-tech-a@example.test', 'technician', true),
    (v_owner_b, v_lab_b, 'مالك ب', 'chk-refund-owner-b@example.test', 'owner', true);

  insert into public.doctors (id, lab_id, name, phone) values (v_doc_a, v_lab_a, 'دكتور أ', '01000000011');
  insert into public.doctors (id, lab_id, name, phone) values (v_doc_b, v_lab_b, 'دكتور ب', '01000000012');

  -- الدكتور أ دفع 1000 مقدمًا
  insert into public.payments (lab_id, doctor_id, amount, method) values (v_lab_a, v_doc_a, 1000, 'cash');

  -- قيود النوع والإشارة
  begin
    insert into public.payments (lab_id, doctor_id, amount, method) values (v_lab_a, v_doc_a, -50, 'cash');
    raise exception 'FAIL 1: دفعة بمبلغ سالب اتقبلت';
  exception when check_violation then null;
  end;
  begin
    insert into public.payments (lab_id, doctor_id, amount, method, kind) values (v_lab_a, v_doc_a, 50, 'cash', 'refund');
    raise exception 'FAIL 2: رد بمبلغ موجب اتقبل';
  exception when check_violation then null;
  end;
  begin
    insert into public.payments (lab_id, doctor_id, amount, method, kind) values (v_lab_a, v_doc_a, 50, 'cash', 'bonus');
    raise exception 'FAIL 3: نوع دفعة غلط اتقبل';
  exception when check_violation then null;
  end;
  begin
    insert into public.payments (lab_id, doctor_id, amount, method) values (v_lab_a, v_doc_a, 0, 'cash');
    raise exception 'FAIL 4: دفعة بمبلغ صفر اتقبلت';
  exception when check_violation then null;
  end;

  -- طلب مسلّم بـ 300 (بيتحسب) وطلب ملغي بـ 5000 (مايتحسبش)
  begin
    insert into public.orders (id, lab_id, doctor_id, patient_name, procedure_code, teeth, due_date, status, delivered_on)
    values (v_order, v_lab_a, v_doc_a, 'مريض تجريبي', coalesce((select code from public.catalog_items limit 1), 'crown'), array['11'], current_date, 'delivered', current_date);
    insert into public.order_pricing (order_id, lab_id, unit_price, total_price) values (v_order, v_lab_a, 300, 300)
    on conflict (order_id) do update set unit_price = 300, total_price = 300;

    insert into public.orders (id, lab_id, doctor_id, patient_name, procedure_code, teeth, due_date, status, delivered_on, cancelled_at)
    values (v_cancelled, v_lab_a, v_doc_a, 'مريض ملغي', coalesce((select code from public.catalog_items limit 1), 'crown'), array['12'], current_date, 'delivered', current_date, now());
    insert into public.order_pricing (order_id, lab_id, unit_price, total_price) values (v_cancelled, v_lab_a, 5000, 5000)
    on conflict (order_id) do update set unit_price = 5000, total_price = 5000;
    v_order_ok := '1';
  exception when others then
    raise notice 'مقدرناش نعمل طلب تجريبي (%). فحوص الطلبات بتتخطى.', sqlerrm;
    delete from public.order_pricing where order_id in (v_order, v_cancelled);
    delete from public.orders where id in (v_order, v_cancelled);
  end;

  perform set_config('chk.owner_a', v_owner_a::text, true);
  perform set_config('chk.tech_a', v_tech_a::text, true);
  perform set_config('chk.owner_b', v_owner_b::text, true);
  perform set_config('chk.doc_a', v_doc_a::text, true);
  perform set_config('chk.doc_b', v_doc_b::text, true);
  perform set_config('chk.order_ok', v_order_ok, true);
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
  v_doc uuid := current_setting('chk.doc_a')::uuid;
  v_credit0 numeric := case when current_setting('chk.order_ok') = '1' then 700 else 1000 end;
  v_balance numeric;
  v_id uuid;
  r record;
begin
  -- الرصيد الابتدائي: -(1000 - 300) أو -1000 لو مفيش طلب. الطلب الملغي مايتحسبش.
  v_balance := public.doctor_balance(v_doc);
  if v_balance <> -v_credit0 then
    raise exception 'FAIL 10: الرصيد % والمفروض %', v_balance, -v_credit0;
  end if;

  -- رد جزء من الرصيد
  v_id := public.refund_doctor_credit(v_doc, 100, 'cash', null, 'رجّعنا كاش');
  select amount, kind, method, created_by into r from public.payments where id = v_id;
  if r.kind <> 'refund' or r.amount <> -100 or r.method <> 'cash' or r.created_by is distinct from auth.uid() then
    raise exception 'FAIL 11: صف الرد غلط (%, %, %)', r.kind, r.amount, r.method;
  end if;
  if public.doctor_balance(v_doc) <> -(v_credit0 - 100) then
    raise exception 'FAIL 12: الرصيد بعد الرد % والمفروض %', public.doctor_balance(v_doc), -(v_credit0 - 100);
  end if;

  -- رد أكبر من الرصيد الباقي
  begin
    perform public.refund_doctor_credit(v_doc, v_credit0, 'cash');
    raise exception 'FAIL 13: رد أكبر من الرصيد اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'refund_exceeds_credit' then raise exception 'FAIL 13: خطأ غير متوقع: %', sqlerrm; end if;
  end;

  -- مدخلات غلط
  begin
    perform public.refund_doctor_credit(v_doc, 0, 'cash');
    raise exception 'FAIL 14: رد بمبلغ صفر اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_amount' then raise exception 'FAIL 14: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    perform public.refund_doctor_credit(v_doc, -5, 'cash');
    raise exception 'FAIL 15: رد بمبلغ سالب اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_amount' then raise exception 'FAIL 15: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    perform public.refund_doctor_credit(v_doc, 10, 'bitcoin');
    raise exception 'FAIL 16: طريقة دفع غلط اتقبلت';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_method' then raise exception 'FAIL 16: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    perform public.refund_doctor_credit(v_doc, 10, 'cash', current_date + 3);
    raise exception 'FAIL 17: تاريخ في المستقبل اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'bad_date' then raise exception 'FAIL 17: خطأ غير متوقع: %', sqlerrm; end if;
  end;

  -- رد باقي الرصيد بالظبط: الرصيد يبقى صفر
  perform public.refund_doctor_credit(v_doc, v_credit0 - 100, 'transfer');
  if public.doctor_balance(v_doc) <> 0 then
    raise exception 'FAIL 18: الرصيد بعد رد كل اللي له مش صفر (%)', public.doctor_balance(v_doc);
  end if;

  -- مفيش رصيد بعد كده
  begin
    perform public.refund_doctor_credit(v_doc, 1, 'cash');
    raise exception 'FAIL 19: رد من غير رصيد اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'no_credit' then raise exception 'FAIL 19: خطأ غير متوقع: %', sqlerrm; end if;
  end;

  -- دكتور من معمل تاني
  begin
    perform public.doctor_balance(current_setting('chk.doc_b')::uuid);
    raise exception 'FAIL 20: المالك شاف رصيد دكتور من معمل تاني';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'doctor_not_found' then raise exception 'FAIL 20: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    perform public.refund_doctor_credit(current_setting('chk.doc_b')::uuid, 10, 'cash');
    raise exception 'FAIL 21: المالك رد مبلغ لدكتور من معمل تاني';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'doctor_not_found' then raise exception 'FAIL 21: خطأ غير متوقع: %', sqlerrm; end if;
  end;
end $$;

-- ===== الفني (أ) =====
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('chk.tech_a'), 'role', 'authenticated')::text,
  true
);

do $$
declare
  n int;
begin
  begin
    perform public.doctor_balance(current_setting('chk.doc_a')::uuid);
    raise exception 'FAIL 30: الفني شاف رصيد دكتور';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'forbidden' then raise exception 'FAIL 30: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  begin
    perform public.refund_doctor_credit(current_setting('chk.doc_a')::uuid, 10, 'cash');
    raise exception 'FAIL 31: الفني رد مبلغ';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'forbidden' then raise exception 'FAIL 31: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  select count(*) into n from public.payments;
  if n <> 0 then
    raise exception 'FAIL 32: الفني شاف % دفعة', n;
  end if;
end $$;

-- ===== مالك معمل تاني (ب) =====
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('chk.owner_b'), 'role', 'authenticated')::text,
  true
);

do $$
begin
  begin
    perform public.refund_doctor_credit(current_setting('chk.doc_a')::uuid, 10, 'cash');
    raise exception 'FAIL 40: مالك معمل ب رد مبلغ لدكتور معمل أ';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'doctor_not_found' then raise exception 'FAIL 40: خطأ غير متوقع: %', sqlerrm; end if;
  end;
  if (select count(*) from public.payments where kind = 'refund') <> 0 then
    raise exception 'FAIL 41: مالك معمل ب شاف ردود من معمل أ';
  end if;
end $$;

-- ===== مستخدم غير مسجّل =====
reset role;
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);

do $$
begin
  begin
    perform public.doctor_balance(gen_random_uuid());
    raise exception 'FAIL 50: anon نادى doctor_balance';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.refund_doctor_credit(gen_random_uuid(), 10, 'cash');
    raise exception 'FAIL 51: anon نادى refund_doctor_credit';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;

select 'OK: كل فحوص 041 عدّت' as result;

rollback;
