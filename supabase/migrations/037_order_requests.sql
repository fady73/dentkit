-- 037: طلبات الدكاترة من الصفحة العامة /l/[slug] (من غير حساب).
-- لازم 033 و034 و035 و036 يكونوا اتطبقوا قبله.
--
-- المبدأ:
--  * الطلب المعلّق في order_requests، مش في orders. مبيستهلكش من حد الباقة.
--  * القبول RPC واحد (SECURITY INVOKER، شغّال بصلاحية المالك) بيحوّل الطلب لـ order عادي.
--    التحويل ده هو اللي بيتحسب في حد الباقة (trigger orders_enforce_plan_limit). لو الحد خلص
--    القبول بيفشل بـ plan_limit_reached والطلب يفضل معلّق.
--  * الإدخال من الصفحة العامة عن طريق submit_order_request، ومقفولة على service_role بس.
--    السيرفر بيتحقق من Turnstile الأول، فمفيش طريق لـ anon يعدّي الـ captcha.
--  * الملفات في bucket خاص مؤقت، والتنضيف بيحصل من الـ cron.

begin;

-- 1) الطلبات
create table if not exists public.order_requests (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  status text not null default 'pending_review'
    check (status in ('pending_review', 'accepted', 'rejected', 'expired')),
  doctor_name text not null check (char_length(doctor_name) between 2 and 80),
  doctor_phone text not null check (doctor_phone ~ '^01[0-9]{9}$'),
  clinic_name text check (clinic_name is null or char_length(clinic_name) <= 80),
  patient_name text not null check (char_length(patient_name) between 1 and 80),
  work_type_code text not null,
  teeth text[] not null check (cardinality(teeth) between 1 and 32),
  pontics text[] not null default '{}',
  shade text not null default 'غير محدد' check (char_length(shade) <= 20),
  notes text check (notes is null or char_length(notes) <= 1000),
  due_date date not null,
  order_id uuid references public.orders(id) on delete set null,
  reviewed_by uuid,
  reviewed_at timestamptz,
  reject_reason text check (reject_reason is null or char_length(reject_reason) <= 300),
  files_finalized_at timestamptz,
  files_cleaned_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

create index if not exists order_requests_lab_status_idx
  on public.order_requests (lab_id, status, created_at desc);
create index if not exists order_requests_cleanup_idx
  on public.order_requests (status, expires_at);

create table if not exists public.order_request_files (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.order_requests(id) on delete cascade,
  lab_id uuid not null references public.labs(id) on delete cascade,
  path text not null unique,
  name text not null check (char_length(name) <= 200),
  mime text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 20971520),
  created_at timestamptz not null default now(),
  moved_at timestamptz
);

create index if not exists order_request_files_request_idx on public.order_request_files (request_id);

-- سجل المحاولات للـ rate limit (hash بس، مفيش IP ولا رقم خام)
create table if not exists public.public_submit_log (
  id bigint generated always as identity primary key,
  lab_id uuid not null references public.labs(id) on delete cascade,
  ip_hash text not null,
  phone_hash text not null,
  created_at timestamptz not null default now()
);

create index if not exists public_submit_log_ip_idx on public.public_submit_log (ip_hash, created_at desc);
create index if not exists public_submit_log_phone_idx on public.public_submit_log (lab_id, phone_hash, created_at desc);

-- إشعارات المعمل (التطبيق بيعرض badge، ومتاحة لأي إرسال push بعدين)
create table if not exists public.lab_notifications (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  kind text not null check (kind in ('doctor_order')),
  title text not null,
  body text,
  ref_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists lab_notifications_lab_idx on public.lab_notifications (lab_id, read_at, created_at desc);

-- 2) RLS والصلاحيات: المالك بس يقرا. الكتابة من الـ RPCs بس.
alter table public.order_requests enable row level security;
alter table public.order_request_files enable row level security;
alter table public.public_submit_log enable row level security;
alter table public.lab_notifications enable row level security;

drop policy if exists order_requests_owner_select on public.order_requests;
create policy order_requests_owner_select on public.order_requests
  for select to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner());

drop policy if exists order_requests_owner_update on public.order_requests;
create policy order_requests_owner_update on public.order_requests
  for update to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner() and status = 'pending_review')
  with check (lab_id = public.current_lab_id() and public.is_owner());

drop policy if exists order_request_files_owner_select on public.order_request_files;
create policy order_request_files_owner_select on public.order_request_files
  for select to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner());

drop policy if exists lab_notifications_owner_select on public.lab_notifications;
create policy lab_notifications_owner_select on public.lab_notifications
  for select to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner());

drop policy if exists lab_notifications_owner_update on public.lab_notifications;
create policy lab_notifications_owner_update on public.lab_notifications
  for update to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

revoke all on public.order_requests from anon, authenticated, public;
revoke all on public.order_request_files from anon, authenticated, public;
revoke all on public.public_submit_log from anon, authenticated, public;
revoke all on public.lab_notifications from anon, authenticated, public;

grant select on public.order_requests to authenticated;
grant update (status, order_id, reject_reason) on public.order_requests to authenticated;
grant select on public.order_request_files to authenticated;
grant select on public.lab_notifications to authenticated;
grant update (read_at) on public.lab_notifications to authenticated;

-- المالك مايقدرش يغيّر غير حالة الطلب (معلّق ← مقبول مع order حقيقي، أو مرفوض)
create or replace function public.order_requests_guard()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('postgres', 'supabase_admin') or coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  if old.status <> 'pending_review' then
    raise exception 'request_not_pending';
  end if;
  if new.status not in ('accepted', 'rejected') then
    raise exception 'bad_transition';
  end if;
  if new.status = 'accepted' and (
       new.order_id is null
       or not exists (select 1 from public.orders o where o.id = new.order_id and o.lab_id = old.lab_id)
     ) then
    raise exception 'bad_transition';
  end if;
  if (new.lab_id, new.doctor_name, new.doctor_phone, new.clinic_name, new.patient_name, new.work_type_code,
      new.teeth, new.pontics, new.shade, new.notes, new.due_date, new.created_at, new.expires_at)
     is distinct from
     (old.lab_id, old.doctor_name, old.doctor_phone, old.clinic_name, old.patient_name, old.work_type_code,
      old.teeth, old.pontics, old.shade, old.notes, old.due_date, old.created_at, old.expires_at) then
    raise exception 'request_immutable';
  end if;
  new.reviewed_by := auth.uid();
  new.reviewed_at := now();
  return new;
end;
$$;

drop trigger if exists order_requests_guard on public.order_requests;
create trigger order_requests_guard
  before update on public.order_requests
  for each row execute function public.order_requests_guard();

-- 3) bucket خاص مؤقت للمرفقات. مفيش policies: الرفع بـ signed URL من السيرفر، والقراءة بـ signed URL للمالك.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'order-request-files', 'order-request-files', false, 20971520,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/octet-stream', 'model/stl', 'application/sla']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 4) الإدخال من الصفحة العامة (service_role بس، بعد التحقق من Turnstile)
create or replace function public.submit_order_request(
  p_slug text,
  p_ip_hash text,
  p_phone_hash text,
  p_doctor_name text,
  p_doctor_phone text,
  p_clinic_name text,
  p_patient_name text,
  p_work_type_code text,
  p_teeth text[],
  p_pontics text[],
  p_shade text,
  p_notes text,
  p_due_date date
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  pg_row public.lab_public_pages;
  l public.labs;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_id uuid;
begin
  if coalesce(length(p_ip_hash), 0) < 16 or coalesce(length(p_phone_hash), 0) < 16 then
    raise exception 'bad_request';
  end if;

  select * into pg_row from public.lab_public_pages where slug = p_slug and is_published and accept_requests;
  if not found then raise exception 'requests_closed'; end if;

  select * into l from public.labs where id = pg_row.lab_id;
  if not found or l.suspended_at is not null or not public.plan_allows_doctor_intake(l.plan, l.plan_expires_at) then
    raise exception 'requests_closed';
  end if;

  if not exists (
    select 1 from public.work_types w
     where w.lab_id = l.id and w.code = p_work_type_code and w.is_active
  ) then
    raise exception 'bad_work_type';
  end if;

  if p_due_date is null or p_due_date < v_today or p_due_date > v_today + 365 then
    raise exception 'bad_due_date';
  end if;

  -- rate limit (بيتقفل لكل IP وكل رقم عشان محاولتين في نفس اللحظة ما يعدّوش الحد)
  perform pg_advisory_xact_lock(hashtext('submit_ip:' || p_ip_hash));
  perform pg_advisory_xact_lock(hashtext('submit_phone:' || l.id::text || p_phone_hash));

  if (select count(*) from public.public_submit_log where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.public_submit_log where ip_hash = p_ip_hash and created_at > now() - interval '1 day') >= 20
     or (select count(*) from public.public_submit_log
          where lab_id = l.id and phone_hash = p_phone_hash and created_at > now() - interval '1 hour') >= 3
     or (select count(*) from public.public_submit_log
          where lab_id = l.id and phone_hash = p_phone_hash and created_at > now() - interval '1 day') >= 10 then
    raise exception 'rate_limited';
  end if;

  if (select count(*) from public.order_requests where lab_id = l.id and status = 'pending_review') >= 100 then
    raise exception 'lab_full';
  end if;

  insert into public.public_submit_log (lab_id, ip_hash, phone_hash) values (l.id, p_ip_hash, p_phone_hash);

  insert into public.order_requests (
    lab_id, doctor_name, doctor_phone, clinic_name, patient_name, work_type_code,
    teeth, pontics, shade, notes, due_date
  ) values (
    l.id, trim(p_doctor_name), p_doctor_phone, nullif(trim(coalesce(p_clinic_name, '')), ''), trim(p_patient_name),
    p_work_type_code, p_teeth, coalesce(p_pontics, '{}'), coalesce(nullif(p_shade, ''), 'غير محدد'),
    nullif(trim(coalesce(p_notes, '')), ''), p_due_date
  ) returning id into v_id;

  insert into public.lab_notifications (lab_id, kind, title, body, ref_id)
  values (l.id, 'doctor_order', 'طلب جديد من صفحة المعمل', trim(p_doctor_name) || ' · ' || trim(p_patient_name), v_id);

  return jsonb_build_object('id', v_id, 'lab_id', l.id);
end;
$$;

revoke all on function public.submit_order_request(text, text, text, text, text, text, text, text, text[], text[], text, text, date)
  from public, anon, authenticated;
grant execute on function public.submit_order_request(text, text, text, text, text, text, text, text, text[], text[], text, text, date)
  to service_role;

-- 5) القبول: SECURITY INVOKER عمدًا. شغّال بصلاحية المالك فـ orders_enforce_plan_limit بيحسب الطلب.
create or replace function public.accept_order_request(
  p_id uuid,
  p_doctor_id uuid default null,
  p_create_doctor boolean default false
) returns jsonb
language plpgsql
as $$
declare
  r public.order_requests;
  v_doctor uuid;
  v_order uuid;
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;

  select * into r from public.order_requests
   where id = p_id and lab_id = public.current_lab_id()
   for update;
  if not found then raise exception 'request_not_found'; end if;
  if r.status <> 'pending_review' then raise exception 'request_not_pending'; end if;

  if p_doctor_id is not null then
    select id into v_doctor from public.doctors where id = p_doctor_id and lab_id = r.lab_id;
    if v_doctor is null then raise exception 'doctor_not_found'; end if;
  elsif p_create_doctor then
    insert into public.doctors (lab_id, name, phone, clinic)
    values (r.lab_id, r.doctor_name, r.doctor_phone, r.clinic_name)
    returning id into v_doctor;
  else
    raise exception 'doctor_required';
  end if;

  insert into public.orders (
    lab_id, doctor_id, patient_name, procedure_code, teeth, pontics, shade, kind, due_date, notes, source, created_by
  ) values (
    r.lab_id, v_doctor, r.patient_name, r.work_type_code, r.teeth, r.pontics, r.shade, 'normal', r.due_date, r.notes,
    'doctor', auth.uid()
  ) returning id into v_order;

  insert into public.order_events (order_id, lab_id, actor_id, from_status, to_status, note)
  values (v_order, r.lab_id, auth.uid(), null, 'receive', 'طلب من صفحة المعمل');

  update public.order_requests set status = 'accepted', order_id = v_order where id = r.id;

  return jsonb_build_object('order_id', v_order, 'doctor_id', v_doctor, 'lab_id', r.lab_id);
end;
$$;

revoke all on function public.accept_order_request(uuid, uuid, boolean) from public, anon;
grant execute on function public.accept_order_request(uuid, uuid, boolean) to authenticated;

create or replace function public.reject_order_request(p_id uuid, p_reason text default null)
returns void
language plpgsql
as $$
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  update public.order_requests
     set status = 'rejected',
         reject_reason = nullif(left(trim(coalesce(p_reason, '')), 300), '')
   where id = p_id and lab_id = public.current_lab_id() and status = 'pending_review';
  if not found then raise exception 'request_not_pending'; end if;
end;
$$;

revoke all on function public.reject_order_request(uuid, text) from public, anon;
grant execute on function public.reject_order_request(uuid, text) to authenticated;

-- 6) الانتهاء بعد 30 يوم + تنضيف سجل المحاولات (من الـ cron بـ service_role)
create or replace function public.expire_order_requests()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  update public.order_requests set status = 'expired'
   where status = 'pending_review' and expires_at < now();
  get diagnostics n = row_count;

  delete from public.public_submit_log where created_at < now() - interval '7 days';
  return n;
end;
$$;

revoke all on function public.expire_order_requests() from public, anon, authenticated;
grant execute on function public.expire_order_requests() to service_role;

notify pgrst, 'reload schema';

commit;
