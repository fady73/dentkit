-- المرحلة 1 (3): تحصيل InstaPay وVodafone Cash.
-- المعمل بيحدد رقمه في الإعدادات، والدكتور من بوابته (من غير تسجيل دخول) بيدفع ويرفع صورة التحويل،
-- وصاحب المعمل بيأكد فيتحول لدفعة (payments).
--
-- لازم 027 يكون اتنفذ قبله.
--  - lab_payment_methods: أرقام التحصيل (لصاحب المعمل بس).
--  - payment_claims: إيصالات الدكاترة. مفيش أي policy للـ anon: الإنشاء بيحصل من السيرفر بس
--    (service role) بعد التحقق من توكن الدكتور.
--  - bucket payment-proofs خاص: القراءة لصاحب المعمل، والرفع من السيرفر بس.
--  - confirm_payment_claim: بتأكد الإيصال وتعمل الدفعة في transaction واحدة (مرة واحدة بس).

begin;

-- ============ طرق التحصيل ============

create table if not exists public.lab_payment_methods (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  kind text not null check (kind in ('instapay', 'vodafone_cash')),
  handle text not null check (char_length(handle) between 3 and 60),
  account_name text check (char_length(account_name) <= 60),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (lab_id, kind)
);

alter table public.lab_payment_methods enable row level security;

drop policy if exists lab_payment_methods_owner on public.lab_payment_methods;
create policy lab_payment_methods_owner on public.lab_payment_methods for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

-- نقل الأرقام اللي اتحفظت قبل كده في labs.instapay / labs.vodafone_cash (migration 027_doctor_link)
-- الأعمدة نفسها بتفضل زي ما هي عشان أي كود قديم ما يقعش.
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'labs' and column_name = 'instapay') then
    insert into public.lab_payment_methods (lab_id, kind, handle, is_active)
    select l.id, 'instapay', trim(l.instapay), true
      from public.labs l
     where length(trim(coalesce(l.instapay, ''))) between 3 and 60
    on conflict (lab_id, kind) do nothing;
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'labs' and column_name = 'vodafone_cash') then
    insert into public.lab_payment_methods (lab_id, kind, handle, is_active)
    select l.id, 'vodafone_cash', trim(l.vodafone_cash), true
      from public.labs l
     where length(trim(coalesce(l.vodafone_cash, ''))) between 3 and 60
    on conflict (lab_id, kind) do nothing;
  end if;
end $$;

-- ============ الدفعات: طريقة جديدة ============

-- الدفعات بتقبل فودافون كاش كمان. القيد بيتمسح بالاسم وعلى عمود method بس (زي migration 022).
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
  check (method in ('cash', 'transfer', 'instapay', 'vodafone_cash'));

-- ============ إيصالات الدكاترة ============

create table if not exists public.payment_claims (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  amount numeric(10,2) not null check (amount > 0 and amount <= 1000000),
  method text not null check (method in ('instapay', 'vodafone_cash')),
  reference text check (char_length(reference) <= 60),
  proof_path text not null,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  reject_reason text check (char_length(reject_reason) <= 200),
  payment_id uuid references public.payments(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id)
);

create index if not exists payment_claims_lab_status_idx on public.payment_claims (lab_id, status, created_at desc);
create index if not exists payment_claims_doctor_idx on public.payment_claims (doctor_id, created_at desc);

alter table public.payment_claims enable row level security;

drop policy if exists payment_claims_owner on public.payment_claims;
create policy payment_claims_owner on public.payment_claims for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

-- ============ صور الإيصالات (خاصة) ============
-- المسار: <lab_id>/<doctor_id>/<ملف>. الرفع من السيرفر (service role) بس، والقراءة لصاحب المعمل.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists payment_proofs_read on storage.objects;
create policy payment_proofs_read on storage.objects for select to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1] = public.current_lab_id()::text
    and public.is_owner()
  );

drop policy if exists payment_proofs_delete on storage.objects;
create policy payment_proofs_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1] = public.current_lab_id()::text
    and public.is_owner()
  );

-- ============ تأكيد الإيصال ============

create or replace function public.confirm_payment_claim(p_claim uuid, p_amount numeric default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.payment_claims%rowtype;
  v_amount numeric(10,2);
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

  insert into public.payments (lab_id, doctor_id, amount, method, note, created_by)
  values (
    c.lab_id,
    c.doctor_id,
    v_amount,
    c.method,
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

revoke all on function public.confirm_payment_claim(uuid, numeric) from public, anon;
grant execute on function public.confirm_payment_claim(uuid, numeric) to authenticated;

create or replace function public.reject_payment_claim(p_claim uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'مراجعة الإيصالات لصاحب المعمل بس';
  end if;

  update public.payment_claims
     set status = 'rejected',
         reject_reason = nullif(left(coalesce(p_reason, ''), 200), ''),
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

-- ============ بيانات الدفع للبوابة العامة (بتوكن الدكتور) ============
-- أرقام التحصيل الفعّالة + آخر الإيصالات اللي الدكتور بعتها وحالتها. من غير أي بيانات تانية.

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

commit;

notify pgrst, 'reload schema';
