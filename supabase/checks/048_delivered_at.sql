-- فحص 048: وقت التسليم الفعلي.
-- شغّله في SQL Editor بعد 048. بيعمل معمل تجريبي جوه transaction وبيتراجع في الآخر، فمفيش حاجة بتتغيّر.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع "OK: كل فحوص 048 عدّت".

begin;

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'orders' and column_name = 'delivered_at') then
    raise exception 'FAIL 1: عمود orders.delivered_at ناقص';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'orders_delivered_at_trg' and tgrelid = 'public.orders'::regclass) then
    raise exception 'FAIL 2: trigger orders_delivered_at_trg ناقص';
  end if;
  -- مفيش طلب متسلم من غير وقت تسليم بعد الـ backfill
  if exists (select 1 from public.orders where status = 'delivered' and delivered_at is null) then
    raise exception 'FAIL 3: فيه طلبات متسلمة من غير delivered_at (الـ backfill ما اشتغلش)';
  end if;
  if exists (select 1 from public.orders where status <> 'delivered' and delivered_at is not null) then
    raise exception 'FAIL 4: فيه طلبات مش متسلمة وعليها delivered_at';
  end if;
end $$;

do $$
declare
  v_lab uuid := gen_random_uuid();
  v_doc uuid := gen_random_uuid();
  v_order uuid := gen_random_uuid();
  v_wt text := 'chk_crown_048';
  v_at timestamptz;
  v_on date;
begin
  insert into public.labs (id, name, plan) values (v_lab, 'معمل فحص 048', 'enterprise');
  insert into public.work_types (lab_id, code, name) values (v_lab, v_wt, 'تاج تجربة');
  insert into public.doctors (id, lab_id, name, phone) values (v_doc, v_lab, 'دكتور فحص 048', '01000000048');
  insert into public.orders (id, lab_id, doctor_id, patient_name, procedure_code, teeth, due_date, status)
  values (v_order, v_lab, v_doc, 'مريض', v_wt, array['11'], current_date + 10, 'ready');

  select delivered_at into v_at from public.orders where id = v_order;
  if v_at is not null then raise exception 'FAIL 5: طلب جاهز عليه delivered_at'; end if;

  -- التقدّم لقدام مسموح من غير مستخدم (زي السيرفر)
  update public.orders set status = 'delivered' where id = v_order;
  select delivered_at, delivered_on into v_at, v_on from public.orders where id = v_order;
  if v_at is null or v_at < now() - interval '1 minute' then
    raise exception 'FAIL 6: delivered_at ما اتسجلش وقت التسليم';
  end if;
  if v_on is distinct from (now() at time zone 'Africa/Cairo')::date then
    raise exception 'FAIL 7: delivered_on مش متطابق مع delivered_at';
  end if;

  -- تعديل حاجة تانية في الطلب ما يغيّرش وقت التسليم
  update public.orders set notes = 'ملاحظة' where id = v_order;
  if (select delivered_at from public.orders where id = v_order) is distinct from v_at then
    raise exception 'FAIL 8: delivered_at اتغير من غير ما الحالة تتغير';
  end if;

  raise notice 'OK: كل فحوص 048 عدّت';
end $$;

rollback;
