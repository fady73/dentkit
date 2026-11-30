-- صفحة التحويلات للمالك (/payments/transfers): إيصالات الدكاترة اللي بتتبعت من /d/[token].
-- الجدول موجود من 029 (payment_claims) فمفيش جدول جديد. اللي بيتضاف هنا:
--  1) طريقتين جداد: bank_transfer (تحويل بنكي) وother (أخرى باسم يكتبه الدكتور).
--  2) payment_claims.method_label (إجباري لـ other) وtransferred_on (تاريخ التحويل، اختياري).
--  3) payments.method_label عشان الدفعة المتأكدة تعرض اسم الطريقة لـ other.
--  4) confirm_payment_claim بتاخد تاريخ الدفعة، وreject_payment_claim بتطلب سبب إجباري.
--  5) get_doctor_pay_info بترجّع الطرق الأربعة وتفاصيل الإيصال (من غير مسار الصورة).
--  6) payment_claims_page وpayment_claims_summary للقايمة والإجماليات (بصلاحية المستخدم، فالـ RLS شغّالة).
--  7) Realtime على payment_claims (الـ RLS بتمنع الفني من استقبال أي حدث).
--
-- لازم 029 و033 (is_owner للمالك بس) يكونوا اتنفذوا قبله. الفحص: supabase/checks/038_payment_transfers.sql
-- إضافات بس: الكود القديم بيفضل شغّال. نفّذه قبل رفع الكود الجديد.

begin;

-- ============ 1) الطرق الجديدة ============

-- قيد kind في lab_payment_methods: بيتمسح بالاسم وعلى عمود kind بس
do $$
declare
  r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid
     and att.attnum = any (con.conkey)
    where con.conrelid = 'public.lab_payment_methods'::regclass
      and con.contype = 'c'
      and att.attname = 'kind'
  loop
    execute format('alter table public.lab_payment_methods drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.lab_payment_methods drop constraint if exists lab_payment_methods_kind_check;
alter table public.lab_payment_methods
  add constraint lab_payment_methods_kind_check
  check (kind in ('instapay', 'vodafone_cash', 'bank_transfer', 'other'));

-- قيد method في payment_claims
do $$
declare
  r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid
     and att.attnum = any (con.conkey)
    where con.conrelid = 'public.payment_claims'::regclass
      and con.contype = 'c'
      and att.attname = 'method'
  loop
    execute format('alter table public.payment_claims drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.payment_claims drop constraint if exists payment_claims_method_check;
alter table public.payment_claims
  add constraint payment_claims_method_check
  check (method in ('instapay', 'vodafone_cash', 'bank_transfer', 'other'));

-- قيد method في payments (الدفعة المتأكدة بتاخد نفس الطريقة)
do $$
declare
  r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid
     and att.attnum = any (con.conkey)
    where con.conrelid = 'public.payments'::regclass
      and con.contype = 'c'
      and att.attname = 'method'
  loop
    execute format('alter table public.payments drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.payments drop constraint if exists payments_method_check;
alter table public.payments
  add constraint payments_method_check
  check (method in ('cash', 'transfer', 'instapay', 'vodafone_cash', 'bank_transfer', 'other'));

-- ============ 2) أعمدة الإيصال ============

alter table public.payment_claims add column if not exists method_label text;
alter table public.payment_claims add column if not exists transferred_on date;

-- other لازم له اسم من 2 لـ 40 حرف، والباقي من غير اسم
alter table public.payment_claims drop constraint if exists payment_claims_method_label_check;
alter table public.payment_claims
  add constraint payment_claims_method_label_check
  check (
    (method = 'other' and char_length(btrim(coalesce(method_label, ''))) between 2 and 40)
    or (method <> 'other' and method_label is null)
  );

alter table public.payments add column if not exists method_label text;
alter table public.payments drop constraint if exists payments_method_label_check;
alter table public.payments
  add constraint payments_method_label_check
  check (method_label is null or char_length(method_label) <= 40);

-- تاريخ التحويل: مش في المستقبل ومش أقدم من 60 يوم (عند الإدخال بس، عشان الإيصالات القديمة ما تتأثرش)
create or replace function public.payment_claims_validate()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if new.transferred_on is not null
     and (new.transferred_on > v_today or new.transferred_on < v_today - 60) then
    raise exception 'تاريخ التحويل لازم يكون خلال آخر 60 يوم ومش في المستقبل';
  end if;
  return new;
end
$$;

drop trigger if exists payment_claims_validate on public.payment_claims;
create trigger payment_claims_validate
  before insert on public.payment_claims
  for each row execute function public.payment_claims_validate();

-- فهارس القايمة والعدّاد، وإيصال واحد لكل دفعة
create index if not exists payment_claims_lab_created_idx on public.payment_claims (lab_id, created_at desc);
create index if not exists payment_claims_lab_doctor_idx on public.payment_claims (lab_id, doctor_id, created_at desc);
create index if not exists payment_claims_pending_idx on public.payment_claims (lab_id) where status = 'pending';
create unique index if not exists payment_claims_payment_uidx on public.payment_claims (payment_id) where payment_id is not null;

-- ============ 3) تأكيد الإيصال (بتاريخ الدفعة) ============

drop function if exists public.confirm_payment_claim(uuid, numeric);

create or replace function public.confirm_payment_claim(
  p_claim uuid,
  p_amount numeric default null,
  p_paid_on date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.payment_claims%rowtype;
  v_amount numeric(10,2);
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_paid date;
  v_payment uuid;
begin
  if not public.is_owner() then
    raise exception 'تأكيد الإيصالات لصاحب المعمل بس';
  end if;

  select * into c
    from public.payment_claims
   where id = p_claim and lab_id = public.current_lab_id()
   for update;
  if not found then
    raise exception 'الإيصال مش موجود';
  end if;
  if c.status <> 'pending' then
    raise exception 'الإيصال ده اتراجع قبل كده';
  end if;

  v_amount := round(coalesce(p_amount, c.amount), 2);
  if v_amount <= 0 or v_amount > 1000000 then
    raise exception 'المبلغ مش صحيح';
  end if;

  -- تاريخ الدفعة: اللي المالك اختاره، وإلا تاريخ التحويل لو صحيح، وإلا النهارده
  v_paid := coalesce(
    p_paid_on,
    case when c.transferred_on is not null and c.transferred_on <= v_today then c.transferred_on end,
    v_today
  );
  if v_paid > v_today or v_paid < v_today - 366 then
    raise exception 'تاريخ الدفعة مش صحيح';
  end if;

  insert into public.payments (lab_id, doctor_id, amount, method, method_label, paid_on, note, created_by)
  values (
    c.lab_id,
    c.doctor_id,
    v_amount,
    c.method,
    c.method_label,
    v_paid,
    'إيصال من بوابة الدكتور' || coalesce(' · مرجع ' || nullif(c.reference, ''), ''),
    auth.uid()
  )
  returning id into v_payment;

  update public.payment_claims
     set status = 'confirmed',
         payment_id = v_payment,
         reviewed_at = now(),
         reviewed_by = auth.uid()
   where id = c.id;

  return v_payment;
end
$$;

revoke all on function public.confirm_payment_claim(uuid, numeric, date) from public, anon;
grant execute on function public.confirm_payment_claim(uuid, numeric, date) to authenticated;

-- ============ 4) رفض الإيصال (السبب إجباري) ============

create or replace function public.reject_payment_claim(p_claim uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := left(btrim(coalesce(p_reason, '')), 200);
begin
  if not public.is_owner() then
    raise exception 'مراجعة الإيصالات لصاحب المعمل بس';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'سبب الرفض مطلوب (3 حروف على الأقل)';
  end if;

  update public.payment_claims
     set status = 'rejected',
         reject_reason = v_reason,
         reviewed_at = now(),
         reviewed_by = auth.uid()
   where id = p_claim
     and lab_id = public.current_lab_id()
     and status = 'pending';

  if not found then
    raise exception 'الإيصال مش موجود أو اتراجع قبل كده';
  end if;
end
$$;

revoke all on function public.reject_payment_claim(uuid, text) from public, anon;
grant execute on function public.reject_payment_claim(uuid, text) to authenticated;

-- ============ 5) بيانات الدفع للبوابة العامة ============
-- من غير proof_path ولا أي بيانات تانية. الدكتور بيشوف إيصالاته وحالتها وسبب الرفض.

create or replace function public.get_doctor_pay_info(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  doc public.doctors%rowtype;
begin
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;

  select * into doc from public.doctors where portal_token = p_token;
  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'methods', coalesce((
      select jsonb_agg(
        jsonb_build_object('kind', m.kind, 'handle', m.handle, 'account_name', m.account_name)
        order by m.kind
      )
      from public.lab_payment_methods m
      where m.lab_id = doc.lab_id and m.is_active
    ), '[]'::jsonb),
    'claims', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'amount', c.amount,
          'method', c.method,
          'method_label', c.method_label,
          'reference', c.reference,
          'transferred_on', c.transferred_on,
          'status', c.status,
          'reject_reason', c.reject_reason,
          'created_at', c.created_at
        )
        order by c.created_at desc
      )
      from (
        select * from public.payment_claims
        where doctor_id = doc.id
        order by created_at desc
        limit 10
      ) c
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_doctor_pay_info(text) from public;
grant execute on function public.get_doctor_pay_info(text) to anon, authenticated;

-- ============ 6) قايمة التحويلات والإجماليات ============
-- security invoker: الـ RLS بتاعة payment_claims (للمالك بس ولمعمله بس) هي اللي بتحكم.
-- الفترة بتتحسب بتاريخ رفع الإيصال بتوقيت القاهرة (p_from و p_to مشمولين).

create or replace function public.payment_claims_page(
  p_status text default null,
  p_doctor uuid default null,
  p_method text default null,
  p_from date default null,
  p_to date default null,
  p_limit int default 20,
  p_offset int default 0
)
returns table (
  id uuid,
  doctor_id uuid,
  doctor_name text,
  amount numeric,
  confirmed_amount numeric,
  method text,
  method_label text,
  reference text,
  transferred_on date,
  proof_path text,
  status text,
  reject_reason text,
  created_at timestamptz,
  reviewed_at timestamptz,
  total_count bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    c.id,
    c.doctor_id,
    d.name as doctor_name,
    c.amount,
    p.amount as confirmed_amount,
    c.method,
    c.method_label,
    c.reference,
    c.transferred_on,
    c.proof_path,
    c.status,
    c.reject_reason,
    c.created_at,
    c.reviewed_at,
    count(*) over () as total_count
  from public.payment_claims c
  join public.doctors d on d.id = c.doctor_id
  left join public.payments p on p.id = c.payment_id
  where (p_status is null or c.status = p_status)
    and (p_doctor is null or c.doctor_id = p_doctor)
    and (p_method is null or c.method = p_method)
    and (p_from is null or (c.created_at at time zone 'Africa/Cairo')::date >= p_from)
    and (p_to is null or (c.created_at at time zone 'Africa/Cairo')::date <= p_to)
  order by c.created_at desc, c.id
  limit least(greatest(coalesce(p_limit, 20), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

revoke all on function public.payment_claims_page(text, uuid, text, date, date, int, int) from public, anon;
grant execute on function public.payment_claims_page(text, uuid, text, date, date, int, int) to authenticated;

-- الإجماليات: المؤكد بمبلغ الدفعة الفعلي (لو المالك عدّل المبلغ)، والمعلّق والمرفوض بمبلغ الإيصال
create or replace function public.payment_claims_summary(
  p_doctor uuid default null,
  p_method text default null,
  p_from date default null,
  p_to date default null
)
returns table (
  confirmed_amount numeric,
  confirmed_count bigint,
  pending_amount numeric,
  pending_count bigint,
  rejected_amount numeric,
  rejected_count bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    coalesce(sum(coalesce(p.amount, c.amount)) filter (where c.status = 'confirmed'), 0),
    count(*) filter (where c.status = 'confirmed'),
    coalesce(sum(c.amount) filter (where c.status = 'pending'), 0),
    count(*) filter (where c.status = 'pending'),
    coalesce(sum(c.amount) filter (where c.status = 'rejected'), 0),
    count(*) filter (where c.status = 'rejected')
  from public.payment_claims c
  left join public.payments p on p.id = c.payment_id
  where (p_doctor is null or c.doctor_id = p_doctor)
    and (p_method is null or c.method = p_method)
    and (p_from is null or (c.created_at at time zone 'Africa/Cairo')::date >= p_from)
    and (p_to is null or (c.created_at at time zone 'Africa/Cairo')::date <= p_to)
$$;

revoke all on function public.payment_claims_summary(uuid, text, date, date) from public, anon;
grant execute on function public.payment_claims_summary(uuid, text, date, date) to authenticated;

-- ============ 7) Realtime ============
-- الاشتراك بيتفلتر بالـ RLS: المالك بس هو اللي بيستقبل تحويلات معمله.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payment_claims'
     ) then
    alter publication supabase_realtime add table public.payment_claims;
  end if;
end $$;

commit;

notify pgrst, 'reload schema';
