-- فحص 045 (محرك إرسال إشعارات الطاقم): حجز الدفعات، إعادة المحاولة، وطلبات الصفحة العامة للفنيين.
-- شغّله في SQL Editor بعد 045 (و040). بيعمل بياناته بنفسه جوه transaction وبيتراجع في الآخر، فمفيش حاجة بتتغيّر.
-- ملحوظة: في الأول بيحوّل أي إشعار معلّق حقيقي لـ skipped جوه الـ transaction عشان ما يدخلش في العدّ، وده بيتراجع برضه.
-- لو أي فحص فشل هتظهر رسالة FAIL.

begin;

update public.lab_notifications set push_state = 'skipped' where push_state = 'pending';

do $$
declare
  v_lab uuid := gen_random_uuid();
  v_owner uuid := gen_random_uuid();
  v_tech uuid := gen_random_uuid();
  v_gone uuid := gen_random_uuid();
  v_n_owner uuid := gen_random_uuid(); v_n_tech uuid := gen_random_uuid(); v_n_a uuid := gen_random_uuid();
  v_n_future uuid := gen_random_uuid(); v_n_old uuid := gen_random_uuid(); v_n_stuck uuid := gen_random_uuid();
  v_n_reclaim uuid := gen_random_uuid(); v_n_inflight uuid := gen_random_uuid(); v_n_skip uuid := gen_random_uuid();
  r record;
begin
  insert into public.labs (id, name, plan) values (v_lab, 'chk dispatch lab', 'enterprise');
  insert into auth.users (id, email, aud, role) values
    (v_owner, 'chk-disp-owner@example.test', 'authenticated', 'authenticated'),
    (v_tech, 'chk-disp-tech@example.test', 'authenticated', 'authenticated'),
    (v_gone, 'chk-disp-gone@example.test', 'authenticated', 'authenticated');
  insert into public.profiles (id, lab_id, full_name, email, role, active, archived_at) values
    (v_owner, v_lab, 'مالك', 'chk-disp-owner@example.test', 'owner', true, null),
    (v_tech, v_lab, 'فني', 'chk-disp-tech@example.test', 'technician', true, null),
    (v_gone, v_lab, 'فني موقوف', 'chk-disp-gone@example.test', 'technician', false, now());

  -- 1) طلب من الصفحة العامة (من غير user_id): للمالك، والرابط /requests، ومعلّق
  insert into public.lab_notifications (id, lab_id, kind, title, body, ref_id)
  values (v_n_owner, v_lab, 'doctor_order', 'طلب جديد من صفحة المعمل', 'دكتور · خدمة', gen_random_uuid());
  select user_id, url, push_state into r from public.lab_notifications where id = v_n_owner;
  if r.user_id is distinct from v_owner then
    raise exception 'FAIL 1: طلب الصفحة العامة ماراحش للمالك';
  end if;
  if r.url is distinct from '/requests' or r.push_state <> 'pending' then
    raise exception 'FAIL 2: رابط أو حالة طلب الصفحة العامة غلط (% / %)', r.url, r.push_state;
  end if;

  -- 2) نفس النوع لفني شغال: مسموح دلوقتي (045)
  begin
    insert into public.lab_notifications (id, lab_id, user_id, kind, title, body, url, dedupe_key)
    values (v_n_tech, v_lab, v_tech, 'doctor_order', 'طلب جديد من صفحة المعمل', 'دكتور · خدمة', '/requests', 'doctor_order:chk');
  exception when others then
    raise exception 'FAIL 3: doctor_order لفني اترفض (%). هل 045 اتطبقت؟', sqlerrm;
  end;

  -- 3) الأنواع الخاصة بالمالك لسه مرفوضة للفني
  begin
    insert into public.lab_notifications (lab_id, user_id, kind, title) values (v_lab, v_tech, 'payment_transfer', 'x');
    raise exception 'FAIL 4: نوع خاص بالمالك اتسجّل لفني';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm <> 'notification_kind_owner_only' then raise exception 'FAIL 4: خطأ غير متوقع: %', sqlerrm; end if;
  end;

  -- 4) نوع للطاقم من غير user_id لسه بيتسجّل skipped (ما نعرفش نبعته لمين)
  insert into public.lab_notifications (id, lab_id, kind, title) values (v_n_skip, v_lab, 'due_digest', 'x');
  select user_id, push_state into r from public.lab_notifications where id = v_n_skip;
  if r.user_id is not null or r.push_state <> 'skipped' then
    raise exception 'FAIL 5: due_digest من غير مستلم المفروض يتسجّل skipped';
  end if;

  -- 5) صفوف لفحص الحجز
  insert into public.lab_notifications (id, lab_id, user_id, kind, title) values (v_n_a, v_lab, v_tech, 'new_order', 'جاهز');
  insert into public.lab_notifications (id, lab_id, user_id, kind, title, push_next_at)
  values (v_n_future, v_lab, v_tech, 'new_order', 'لسه بدري', now() + interval '1 hour');
  insert into public.lab_notifications (id, lab_id, user_id, kind, title, created_at)
  values (v_n_old, v_lab, v_tech, 'new_order', 'قديم', now() - interval '3 days');
  insert into public.lab_notifications (id, lab_id, user_id, kind, title, push_attempts, push_claimed_at)
  values (v_n_stuck, v_lab, v_tech, 'new_order', 'علق', 3, now() - interval '10 minutes');
  insert into public.lab_notifications (id, lab_id, user_id, kind, title, push_attempts, push_claimed_at)
  values (v_n_reclaim, v_lab, v_tech, 'new_order', 'محاولة قطعت', 1, now() - interval '10 minutes');
  insert into public.lab_notifications (id, lab_id, user_id, kind, title, push_attempts, push_claimed_at)
  values (v_n_inflight, v_lab, v_tech, 'new_order', 'جاري إرساله', 1, now());

  perform set_config('chk.lab', v_lab::text, true);
  perform set_config('chk.tech', v_tech::text, true);
  perform set_config('chk.n_owner', v_n_owner::text, true);
  perform set_config('chk.n_tech', v_n_tech::text, true);
  perform set_config('chk.n_a', v_n_a::text, true);
  perform set_config('chk.n_future', v_n_future::text, true);
  perform set_config('chk.n_old', v_n_old::text, true);
  perform set_config('chk.n_stuck', v_n_stuck::text, true);
  perform set_config('chk.n_reclaim', v_n_reclaim::text, true);
  perform set_config('chk.n_inflight', v_n_inflight::text, true);
end $$;

-- ===== مستخدم عادي ومجهول: مايقدرش ينادي claim =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('chk.tech'), 'role', 'authenticated')::text, true);

do $$
declare
  n int;
begin
  begin
    perform * from public.lab_notifications_claim(10);
    raise exception 'FAIL 10: مستخدم عادي نادى lab_notifications_claim';
  exception when insufficient_privilege then
    null;
  end;

  -- الفني يقرا طلب الصفحة العامة بتاعه، ومايقراش أعمدة التتبع الداخلية
  select count(*) into n from public.lab_notifications where id = current_setting('chk.n_tech')::uuid;
  if n <> 1 then
    raise exception 'FAIL 11: الفني ماشافش طلب الصفحة العامة بتاعه';
  end if;
  begin
    execute 'select push_claimed_at from public.lab_notifications';
    raise exception 'FAIL 12: الفني قرا push_claimed_at';
  exception when insufficient_privilege then
    null;
  end;
  begin
    execute 'select push_next_at from public.lab_notifications';
    raise exception 'FAIL 13: الفني قرا push_next_at';
  exception when insufficient_privilege then
    null;
  end;
end $$;

reset role;
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);

do $$
begin
  begin
    perform * from public.lab_notifications_claim(10);
    raise exception 'FAIL 14: anon نادى lab_notifications_claim';
  exception when insufficient_privilege then
    null;
  end;
end $$;

-- ===== السيرفر (service_role): الحجز =====
reset role;
set local role service_role;
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

do $$
declare
  claimed uuid[];
  again uuid[];
  x uuid;
  r record;
  one int;
begin
  select coalesce(array_agg(id), '{}') into claimed from public.lab_notifications_claim(100);

  foreach x in array array[
    current_setting('chk.n_owner')::uuid, current_setting('chk.n_tech')::uuid,
    current_setting('chk.n_a')::uuid, current_setting('chk.n_reclaim')::uuid
  ] loop
    if not (x = any(claimed)) then
      raise exception 'FAIL 20: صف جاهز ما اتحجزش (%)', x;
    end if;
  end loop;

  foreach x in array array[
    current_setting('chk.n_future')::uuid, current_setting('chk.n_inflight')::uuid,
    current_setting('chk.n_old')::uuid, current_setting('chk.n_stuck')::uuid
  ] loop
    if x = any(claimed) then
      raise exception 'FAIL 21: صف مش المفروض يتحجز اتحجز (%)', x;
    end if;
  end loop;

  -- المحاولات بتزيد مع الحجز، والحجز بيتسجّل
  select push_attempts, push_claimed_at into r from public.lab_notifications where id = current_setting('chk.n_a')::uuid;
  if r.push_attempts <> 1 or r.push_claimed_at is null then
    raise exception 'FAIL 22: محاولات الصف الجديد % والمفروض 1', r.push_attempts;
  end if;
  select push_attempts into r from public.lab_notifications where id = current_setting('chk.n_reclaim')::uuid;
  if r.push_attempts <> 2 then
    raise exception 'FAIL 23: محاولات الصف اللي اتعاد حجزه % والمفروض 2', r.push_attempts;
  end if;

  -- القديم والعالق اتقفلوا failed
  if (select push_state from public.lab_notifications where id = current_setting('chk.n_old')::uuid) <> 'failed' then
    raise exception 'FAIL 24: الإشعار القديم ما اتقفلش failed';
  end if;
  if (select push_state from public.lab_notifications where id = current_setting('chk.n_stuck')::uuid) <> 'failed' then
    raise exception 'FAIL 25: الإشعار العالق ما اتقفلش failed';
  end if;

  -- حجز تاني مباشرةً مايرجّعش نفس الصفوف
  select coalesce(array_agg(id), '{}') into again from public.lab_notifications_claim(100);
  if again && claimed then
    raise exception 'FAIL 26: الحجز التاني رجّع صفوف اتحجزت';
  end if;

  -- الحد الأقصى للدفعة
  insert into public.lab_notifications (lab_id, user_id, kind, title)
  values (current_setting('chk.lab')::uuid, current_setting('chk.tech')::uuid, 'new_order', 'ز1'),
         (current_setting('chk.lab')::uuid, current_setting('chk.tech')::uuid, 'new_order', 'ز2');
  select count(*) into one from public.lab_notifications_claim(1);
  if one <> 1 then
    raise exception 'FAIL 27: claim(1) رجّع % صف', one;
  end if;
end $$;

reset role;

select 'OK: كل فحوص 045 عدّت' as result;

rollback;
