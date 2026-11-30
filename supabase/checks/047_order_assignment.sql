-- فحص 047: إسناد الطلب لفني.
-- شغّله في SQL Editor بعد 047. بيعمل معمل تجريبي جوه transaction وبيتراجع في الآخر، فمفيش حاجة بتتغيّر.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع "OK: كل فحوص 047 عدّت".

begin;

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'orders' and column_name = 'assigned_to') then
    raise exception 'FAIL 1: عمود orders.assigned_to ناقص';
  end if;
  if to_regclass('public.orders_assigned_to_idx') is null then
    raise exception 'FAIL 2: index الإسناد ناقص';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'orders_assign_guard' and tgrelid = 'public.orders'::regclass) then
    raise exception 'FAIL 3: trigger orders_assign_guard ناقص';
  end if;
end $$;

do $$
declare
  v_lab_a uuid := gen_random_uuid();
  v_lab_b uuid := gen_random_uuid();
  v_owner uuid := gen_random_uuid();
  v_tech uuid := gen_random_uuid();
  v_tech2 uuid := gen_random_uuid();
  v_tech_old uuid := gen_random_uuid();
  v_tech_b uuid := gen_random_uuid();
  v_doc uuid := gen_random_uuid();
  v_order uuid := gen_random_uuid();
  v_wt text := 'chk_crown_047';
begin
  insert into public.labs (id, name, plan) values (v_lab_a, 'معمل فحص 047', 'enterprise');
  insert into public.labs (id, name, plan) values (v_lab_b, 'معمل تاني 047', 'enterprise');
  insert into public.work_types (lab_id, code, name) values (v_lab_a, v_wt, 'تاج تجربة');
  insert into auth.users (id, email, aud, role) values
    (v_owner, 'chk-047-owner@example.test', 'authenticated', 'authenticated'),
    (v_tech, 'chk-047-tech@example.test', 'authenticated', 'authenticated'),
    (v_tech2, 'chk-047-tech2@example.test', 'authenticated', 'authenticated'),
    (v_tech_old, 'chk-047-old@example.test', 'authenticated', 'authenticated'),
    (v_tech_b, 'chk-047-b@example.test', 'authenticated', 'authenticated');
  insert into public.profiles (id, lab_id, full_name, email, role, active, archived_at) values
    (v_owner, v_lab_a, 'مالك', 'chk-047-owner@example.test', 'owner', true, null),
    (v_tech, v_lab_a, 'فني 1', 'chk-047-tech@example.test', 'technician', true, null),
    (v_tech2, v_lab_a, 'فني 2', 'chk-047-tech2@example.test', 'technician', true, null),
    (v_tech_old, v_lab_a, 'فني مؤرشف', 'chk-047-old@example.test', 'technician', false, now()),
    (v_tech_b, v_lab_b, 'فني معمل تاني', 'chk-047-b@example.test', 'technician', true, null);
  insert into public.doctors (id, lab_id, name, phone) values (v_doc, v_lab_a, 'دكتور', '01000000047');
  insert into public.orders (id, lab_id, doctor_id, patient_name, procedure_code, teeth, due_date)
  values (v_order, v_lab_a, v_doc, 'مريض 047', v_wt, array['11'], current_date + 3);

  -- السيرفر / SQL Editor (من غير مستخدم): الإسناد لفني سليم شغّال
  update public.orders set assigned_to = v_tech where id = v_order;
  if (select assigned_to from public.orders where id = v_order) is distinct from v_tech then
    raise exception 'FAIL 10: الإسناد من السيرفر ما اتسجلش';
  end if;

  -- مرفوض: فني من معمل تاني، فني مؤرشف/موقوف، وحساب مش موجود
  begin
    update public.orders set assigned_to = v_tech_b where id = v_order;
    raise exception 'FAIL 11: اتسند لفني من معمل تاني';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    update public.orders set assigned_to = v_tech_old where id = v_order;
    raise exception 'FAIL 12: اتسند لفني مؤرشف';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    update public.orders set assigned_to = gen_random_uuid() where id = v_order;
    raise exception 'FAIL 13: اتسند لحساب مش موجود';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;

  -- فك الإسناد
  update public.orders set assigned_to = null where id = v_order;
  if (select assigned_to from public.orders where id = v_order) is not null then
    raise exception 'FAIL 14: فك الإسناد ما اشتغلش';
  end if;

  perform set_config('chk.lab', v_lab_a::text, true);
  perform set_config('chk.owner', v_owner::text, true);
  perform set_config('chk.tech', v_tech::text, true);
  perform set_config('chk.tech2', v_tech2::text, true);
  perform set_config('chk.order', v_order::text, true);
end $$;

-- ===== المالك: بيقدر يسند ويغيّر =====
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('chk.owner'), 'role', 'authenticated')::text, true);

do $$
begin
  update public.orders set assigned_to = current_setting('chk.tech')::uuid where id = current_setting('chk.order')::uuid;
  if (select assigned_to from public.orders where id = current_setting('chk.order')::uuid) is distinct from current_setting('chk.tech')::uuid then
    raise exception 'FAIL 20: المالك ما قدرش يسند';
  end if;
  update public.orders set assigned_to = current_setting('chk.tech2')::uuid where id = current_setting('chk.order')::uuid;
  if (select assigned_to from public.orders where id = current_setting('chk.order')::uuid) is distinct from current_setting('chk.tech2')::uuid then
    raise exception 'FAIL 21: المالك ما قدرش يغيّر الإسناد';
  end if;
end $$;

-- ===== الفني: ميقدرش يسند ولا يغيّر الإسناد، وبيقدر يحدّث باقي الطلب =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('chk.tech'), 'role', 'authenticated')::text, true);

do $$
begin
  begin
    update public.orders set assigned_to = current_setting('chk.tech')::uuid where id = current_setting('chk.order')::uuid;
    raise exception 'FAIL 30: الفني سند الطلب لنفسه';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    update public.orders set assigned_to = null where id = current_setting('chk.order')::uuid;
    raise exception 'FAIL 31: الفني فك إسناد طلب';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  update public.orders set status = 'design' where id = current_setting('chk.order')::uuid;
  if (select status from public.orders where id = current_setting('chk.order')::uuid) <> 'design' then
    raise exception 'FAIL 32: الفني ما قدرش يحدّث حالة الطلب بعد 047';
  end if;
end $$;

-- ===== مسح حساب الفني بيفك الإسناد من غير ما يكسر الطلب =====
reset role;

do $$
begin
  update public.orders set assigned_to = current_setting('chk.tech2')::uuid where id = current_setting('chk.order')::uuid;
  delete from public.profiles where id = current_setting('chk.tech2')::uuid;
  if not exists (select 1 from public.orders where id = current_setting('chk.order')::uuid and assigned_to is null) then
    raise exception 'FAIL 40: مسح الفني ما فكّش الإسناد';
  end if;
end $$;

select 'OK: كل فحوص 047 عدّت' as result;

rollback;
