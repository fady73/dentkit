-- فحص 038: صفحة التحويلات (الطرق الجديدة، التأكيد والرفض، الصلاحيات، Realtime).
-- شغّله بعد 038. بيتنفذ جوه transaction وبيتراجع، فمفيش حاجة بتتغيّر في بياناتك.
-- محتاج معمل فيه صاحب نشط وفني نشط ودكتور واحد على الأقل.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع نتيجة "كل الفحوصات عدّت".

begin;

create temp table _chk on commit drop as
select
  t.lab_id,
  t.id as tech_id,
  (select o.id from public.profiles o where o.lab_id = t.lab_id and o.role = 'owner' and o.active limit 1) as owner_id,
  (select d.id from public.doctors d where d.lab_id = t.lab_id limit 1) as doctor_id
from public.profiles t
where t.role = 'technician' and t.active
limit 1;

grant select on _chk to authenticated;

do $$
declare
  v_lab uuid;
  v_doc uuid;
begin
  select lab_id, doctor_id into v_lab, v_doc from _chk;
  if v_lab is null or v_doc is null or (select owner_id from _chk) is null then
    raise exception 'محتاج معمل فيه صاحب وفني ودكتور. أضفهم وشغّل الفحص تاني.';
  end if;

  -- 1) الطرق الجديدة
  if (select count(*) from pg_constraint where conrelid = 'public.payment_claims'::regclass
        and conname = 'payment_claims_method_check'
        and pg_get_constraintdef(oid) like '%bank_transfer%' and pg_get_constraintdef(oid) like '%other%') <> 1 then
    raise exception 'FAIL 1: قيد method في payment_claims مش بيقبل bank_transfer وother';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'public.lab_payment_methods'::regclass
        and pg_get_constraintdef(oid) like '%bank_transfer%' and pg_get_constraintdef(oid) like '%other%') < 1 then
    raise exception 'FAIL 2: قيد kind في lab_payment_methods مش بيقبل الطرق الجديدة';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'public.payments'::regclass
        and pg_get_constraintdef(oid) like '%bank_transfer%' and pg_get_constraintdef(oid) like '%other%') < 1 then
    raise exception 'FAIL 3: قيد method في payments مش بيقبل الطرق الجديدة';
  end if;

  -- 2) other لازم له اسم، والباقي من غير اسم
  begin
    insert into public.payment_claims (lab_id, doctor_id, amount, method, proof_path)
    values (v_lab, v_doc, 100, 'other', 'x/y/z.jpg');
    raise exception 'FAIL 4: other اتقبلت من غير اسم';
  exception when check_violation then null;
  end;
  begin
    insert into public.payment_claims (lab_id, doctor_id, amount, method, method_label, proof_path)
    values (v_lab, v_doc, 100, 'instapay', 'اسم', 'x/y/z.jpg');
    raise exception 'FAIL 5: instapay اتقبلت ومعاها اسم طريقة';
  exception when check_violation then null;
  end;
  begin
    insert into public.payment_claims (lab_id, doctor_id, amount, method, proof_path)
    values (v_lab, v_doc, 100, 'paypal', 'x/y/z.jpg');
    raise exception 'FAIL 6: طريقة غير معروفة اتقبلت';
  exception when check_violation then null;
  end;

  -- 3) تاريخ التحويل: مش في المستقبل ومش أقدم من 60 يوم
  begin
    insert into public.payment_claims (lab_id, doctor_id, amount, method, proof_path, transferred_on)
    values (v_lab, v_doc, 100, 'instapay', 'x/y/z.jpg', current_date + 5);
    raise exception 'FAIL 7: تاريخ تحويل في المستقبل اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    insert into public.payment_claims (lab_id, doctor_id, amount, method, proof_path, transferred_on)
    values (v_lab, v_doc, 100, 'instapay', 'x/y/z.jpg', current_date - 90);
    raise exception 'FAIL 8: تاريخ تحويل أقدم من 60 يوم اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;

  -- بيانات الفحص: 3 إيصالات معلّقة (واحد other)
  insert into public.payment_claims (id, lab_id, doctor_id, amount, method, method_label, reference, proof_path, transferred_on)
  values
    ('00000000-0000-4000-8000-0000000000a1', v_lab, v_doc, 250, 'bank_transfer', null, 'REF-1', v_lab::text || '/' || v_doc::text || '/a1.jpg', current_date - 1),
    ('00000000-0000-4000-8000-0000000000a2', v_lab, v_doc, 120, 'other', 'إيداع في الفرع', null, v_lab::text || '/' || v_doc::text || '/a2.jpg', null),
    ('00000000-0000-4000-8000-0000000000a3', v_lab, v_doc, 80, 'vodafone_cash', null, null, v_lab::text || '/' || v_doc::text || '/a3.jpg', null);

  -- 4) رد البوابة العامة مفيهوش proof_path وفيه الحقول الجديدة
  update public.doctors set portal_token = repeat('t', 48) where id = v_doc;
  if (select public.get_doctor_pay_info(repeat('t', 48))::text) like '%proof_path%' then
    raise exception 'FAIL 9: get_doctor_pay_info بترجّع proof_path';
  end if;
  if not coalesce(((public.get_doctor_pay_info(repeat('t', 48)) -> 'claims') -> 0) ? 'method_label', false) then
    raise exception 'FAIL 10: get_doctor_pay_info مش بترجّع method_label';
  end if;

  -- 5) Realtime
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payment_claims') then
    raise exception 'FAIL 11: payment_claims مش في publication الـ Realtime';
  end if;
end $$;

-- ===== الفني: ميشوفش ولا يأكد =====
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select tech_id from _chk), 'role', 'authenticated')::text,
  true
);

do $$
declare
  n int;
begin
  select count(*) into n from public.payment_claims;
  if n <> 0 then
    raise exception 'FAIL 12: الفني شاف % إيصال', n;
  end if;

  select count(*) into n from public.payment_claims_page();
  if n <> 0 then
    raise exception 'FAIL 13: الفني شاف % صف من payment_claims_page', n;
  end if;

  if (select pending_count from public.payment_claims_summary()) <> 0 then
    raise exception 'FAIL 14: الإجماليات بتظهر للفني';
  end if;

  begin
    perform public.confirm_payment_claim('00000000-0000-4000-8000-0000000000a1');
    raise exception 'FAIL 15: الفني أكّد إيصال';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;

  begin
    perform public.reject_payment_claim('00000000-0000-4000-8000-0000000000a3', 'سبب');
    raise exception 'FAIL 16: الفني رفض إيصال';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
end $$;

-- ===== المالك =====
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select owner_id from _chk), 'role', 'authenticated')::text,
  true
);

do $$
declare
  n int;
  v_payment uuid;
  v_before int;
  r record;
begin
  -- القايمة والفلاتر
  select count(*) into n from public.payment_claims_page(p_method => 'other');
  if n < 1 then raise exception 'FAIL 17: فلتر الطريقة مش شغّال'; end if;
  select count(*) into n from public.payment_claims_page(p_status => 'pending', p_limit => 2);
  if n <> 2 then raise exception 'FAIL 18: limit مش شغّال (%)', n; end if;
  if (select total_count from public.payment_claims_page(p_status => 'pending', p_limit => 1)) < 3 then
    raise exception 'FAIL 19: total_count غلط';
  end if;

  -- الإجماليات: المعلّق بيشمل الـ 3
  select * into r from public.payment_claims_summary(p_doctor => (select doctor_id from _chk));
  if r.pending_count < 3 or r.pending_amount < 450 then
    raise exception 'FAIL 20: إجمالي المعلّق غلط (% / %)', r.pending_count, r.pending_amount;
  end if;

  -- رفض من غير سبب مرفوض
  begin
    perform public.reject_payment_claim('00000000-0000-4000-8000-0000000000a3', '  ');
    raise exception 'FAIL 21: الرفض من غير سبب اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;

  perform public.reject_payment_claim('00000000-0000-4000-8000-0000000000a3', 'الصورة مش واضحة');
  if (select status from public.payment_claims where id = '00000000-0000-4000-8000-0000000000a3') <> 'rejected' then
    raise exception 'FAIL 22: الرفض ما اتسجلش';
  end if;

  -- الرفض مبيخصمش من الرصيد: مفيش دفعة
  if (select payment_id from public.payment_claims where id = '00000000-0000-4000-8000-0000000000a3') is not null then
    raise exception 'FAIL 23: الرفض عمل دفعة';
  end if;

  -- التأكيد: دفعة واحدة بتاريخ التحويل، وبمبلغ معدّل
  select count(*) into v_before from public.payments where doctor_id = (select doctor_id from _chk);
  v_payment := public.confirm_payment_claim('00000000-0000-4000-8000-0000000000a1', 240);
  select count(*) into n from public.payments where doctor_id = (select doctor_id from _chk);
  if n <> v_before + 1 then raise exception 'FAIL 24: التأكيد مسجّلش دفعة واحدة'; end if;
  if (select paid_on from public.payments where id = v_payment)
     is distinct from (select transferred_on from public.payment_claims where id = '00000000-0000-4000-8000-0000000000a1') then
    raise exception 'FAIL 25: تاريخ الدفعة مش تاريخ التحويل';
  end if;
  if (select amount from public.payments where id = v_payment) <> 240 then
    raise exception 'FAIL 26: مبلغ الدفعة مش المبلغ المعدّل';
  end if;
  if (select method from public.payments where id = v_payment) <> 'bank_transfer' then
    raise exception 'FAIL 27: طريقة الدفعة غلط';
  end if;

  -- التأكيد التاني لنفس الإيصال بيفشل (مفيش دفعة مكررة)
  begin
    perform public.confirm_payment_claim('00000000-0000-4000-8000-0000000000a1');
    raise exception 'FAIL 28: التأكيد اتكرر';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  select count(*) into n from public.payments where doctor_id = (select doctor_id from _chk);
  if n <> v_before + 1 then raise exception 'FAIL 29: اتعملت دفعة مكررة'; end if;

  -- تأكيد other: الاسم بيتنقل للدفعة، وتاريخ دفعة في المستقبل مرفوض
  begin
    perform public.confirm_payment_claim('00000000-0000-4000-8000-0000000000a2', null, current_date + 10);
    raise exception 'FAIL 30: تاريخ دفعة في المستقبل اتقبل';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  v_payment := public.confirm_payment_claim('00000000-0000-4000-8000-0000000000a2');
  if (select method_label from public.payments where id = v_payment) is distinct from 'إيداع في الفرع' then
    raise exception 'FAIL 31: اسم الطريقة ما اتنقلش للدفعة';
  end if;

  -- الإجماليات بعد التأكيد: المؤكد بمبلغ الدفعة الفعلي (240 + 120)
  select * into r from public.payment_claims_summary(p_doctor => (select doctor_id from _chk));
  if r.confirmed_amount < 360 then
    raise exception 'FAIL 32: إجمالي المؤكد غلط (%)', r.confirmed_amount;
  end if;
end $$;

select 'كل الفحوصات عدّت' as result;

rollback;
