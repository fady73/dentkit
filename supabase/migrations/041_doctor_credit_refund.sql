-- 041: رصيد الدكتور الدائن ورد المبلغ.
-- لازم 033 → 040 يكونوا اتطبقوا قبله. الفحص: supabase/checks/041_doctor_credit_refund.sql
--
-- مفيش جدول أرصدة: رصيد الدكتور بيتحسب دايمًا = مجموع الطلبات المسلّمة - مجموع الدفعات.
-- لو الدكتور دفع أكتر من المستحق الرصيد بيبقى سالب (له رصيد) وبيتخصم لوحده من أي فاتورة جاية.
--
-- بيعمل إيه:
--  1) payments.kind: 'payment' (دفعة، مبلغ موجب) أو 'refund' (رد مبلغ للدكتور، مبلغ سالب).
--     كل المجاميع الحالية (amount) بتفضل شغالة من غير تعديل: الرد بينقص "المدفوع".
--  2) doctor_balance(p_doctor): الرصيد من السيرفر (للمالك بس، ولدكتور في معمله بس).
--  3) refund_doctor_credit(...): المالك يسجّل رد مبلغ، والمبلغ مايعدّيش رصيد الدكتور الدائن.
--     الرصيد بيتحسب جوه الداتابيز بعد قفل الدكتور، فمفيش اعتماد على رقم جاي من الفورم.

begin;

alter table public.payments add column if not exists kind text not null default 'payment';

-- شيل شرط (amount > 0) القديم (اسمه بيختلف من داتابيز لداتابيز) وحط شرط بيربط النوع بالإشارة
do $$
declare
  r record;
begin
  for r in
    select conname
      from pg_constraint
     where conrelid = 'public.payments'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ~ '^CHECK \(\(?amount > \(?0'
  loop
    execute format('alter table public.payments drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.payments drop constraint if exists payments_kind_check;
alter table public.payments add constraint payments_kind_check check (kind in ('payment', 'refund'));

alter table public.payments drop constraint if exists payments_amount_kind_check;
alter table public.payments
  add constraint payments_amount_kind_check
  check ((kind = 'payment' and amount > 0) or (kind = 'refund' and amount < 0));

-- رصيد الدكتور (موجب = عليه، سالب = له رصيد). الفني مالوش وصول (بيشوف صفر صفوف أصلًا).
create or replace function public.doctor_balance(p_doctor uuid)
returns numeric
language plpgsql
stable
set search_path = public
as $$
declare
  v_lab uuid := public.current_lab_id();
begin
  if not public.is_owner() then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.doctors d where d.id = p_doctor and d.lab_id = v_lab) then
    raise exception 'doctor_not_found';
  end if;

  return round(
    coalesce((
      select sum(op.total_price)
        from public.orders o
        join public.order_pricing op on op.order_id = o.id
       where o.doctor_id = p_doctor
         and o.lab_id = v_lab
         and o.status = 'delivered'
         and o.cancelled_at is null
         and o.delivered_on is not null
    ), 0)
    - coalesce((
      select sum(p.amount)
        from public.payments p
       where p.doctor_id = p_doctor
         and p.lab_id = v_lab
    ), 0),
    2
  );
end;
$$;

revoke all on function public.doctor_balance(uuid) from public, anon;
grant execute on function public.doctor_balance(uuid) to authenticated;

-- رد مبلغ للدكتور (كاش أو تحويل). بيتسجّل كدفعة سالبة kind = 'refund'.
create or replace function public.refund_doctor_credit(
  p_doctor uuid,
  p_amount numeric,
  p_method text,
  p_paid_on date default null,
  p_note text default null
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_lab uuid := public.current_lab_id();
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_paid date;
  v_amount numeric(10, 2);
  v_balance numeric;
  v_id uuid;
begin
  if not public.is_owner() then
    raise exception 'forbidden';
  end if;

  v_amount := round(coalesce(p_amount, 0), 2);
  if v_amount <= 0 or v_amount > 1000000 then
    raise exception 'bad_amount';
  end if;
  if p_method is null or p_method not in ('cash', 'transfer', 'instapay', 'vodafone_cash', 'bank_transfer', 'other') then
    raise exception 'bad_method';
  end if;

  v_paid := coalesce(p_paid_on, v_today);
  if v_paid > v_today or v_paid < v_today - 366 then
    raise exception 'bad_date';
  end if;

  -- قفل الدكتور: ردّين في نفس اللحظة ما يعدّوش الرصيد
  perform pg_advisory_xact_lock(hashtext('doctor_balance:' || p_doctor::text));

  v_balance := public.doctor_balance(p_doctor);
  if v_balance >= 0 then
    raise exception 'no_credit';
  end if;
  if v_amount > -v_balance + 0.004 then
    raise exception 'refund_exceeds_credit';
  end if;

  insert into public.payments (lab_id, doctor_id, amount, method, paid_on, note, created_by, kind)
  values (
    v_lab,
    p_doctor,
    -v_amount,
    p_method,
    v_paid,
    left('رد مبلغ للدكتور' || coalesce(' · ' || nullif(btrim(p_note), ''), ''), 300),
    auth.uid(),
    'refund'
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.refund_doctor_credit(uuid, numeric, text, date, text) from public, anon;
grant execute on function public.refund_doctor_credit(uuid, numeric, text, date, text) to authenticated;

commit;

notify pgrst, 'reload schema';
