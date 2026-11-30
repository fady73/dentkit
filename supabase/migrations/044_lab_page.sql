-- 044: رجوع صفحة المعمل العامة (/l/[slug]) وطلبات الدكاترة منها، بشكل جديد المعمل بيتحكم فيه.
-- لازم 033 و034 و035 يكونوا اتطبقوا قبله. خد backup قبل ما تشغّله.
-- الفحص: supabase/checks/044_lab_page.sql
--
-- آمن في كل الحالات: سواء 036 / 037 / 042 / 043 اتطبقوا أو لأ، وآمن لو اتشغّل أكتر من مرة.
--  * بيعمل الجداول لو مش موجودة، وبيصلّح الأعمدة القديمة (زي 042)، وبيضيف الأعمدة الجديدة.
--  * بيرجّع صلاحيات الدوال العامة اللي 043 قفلها (الصفحات بتفضل مش منشورة لحد ما المالك ينشرها بنفسه).
--
-- القواعد:
--  * الزائر (anon) مالوش أي صلاحية على الجداول. الصفحة بتطلع من get_public_lab_page بس، بحقول مختارة يدويًا:
--    مفيش lab_id ولا دكاترة ولا طلبات ولا توكنات. السعر بيظهر بس للخدمة اللي المالك فعّل لها "ابتداءً من".
--  * الإرسال من الصفحة عن طريق submit_lab_page_request: service_role بس (السيرفر بيعمل الحماية من البوتات الأول).
--  * الميزة في باقة basic وفوق (زي استقبال الطلبات قبل كده). لازم plan_allows_lab_page تطابق plans.ts: lab_public_page.
--  * الطلب المعلّق مبيدخلش orders ومبيتحسبش من حد الباقة غير لما المالك يقبله (accept_order_request، SECURITY INVOKER).

begin;

-- ===== 1) الكلمات المحجوزة (لازم تطابق RESERVED_SLUGS في src/lib/lab-page.ts) =====
create or replace function public.is_reserved_slug(p_slug text)
returns boolean
language sql
immutable
as $$
  select p_slug = any (array[
    'admin', 'api', 'login', 'signup', 'register', 'd', 'l', 'send', 'track', 'portal',
    'support', 'suspended', 'no-lab', 'settings', 'today', 'orders', 'doctors', 'accounts',
    'receivables', 'reports', 'subscription', 'users', 'requests', 'auth', 'forgot', 'reset',
    'privacy', 'terms', 'data-deletion', 'www', 'app', 'dentkit', 'help', 'icon', 'manifest',
    'sitemap', 'robots', 'static', 'public', 'null', 'undefined', 'preview', 'profile', 'payments'
  ]);
$$;

-- ===== 2) lab_public_pages =====
create table if not exists public.lab_public_pages (
  lab_id uuid primary key references public.labs(id) on delete cascade,
  slug text not null,
  is_published boolean not null default false,
  accept_requests boolean not null default false,
  updated_at timestamptz not null default now()
);

-- أسماء الأعمدة القديمة (نفس تصحيح 042)
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'lab_public_pages' and column_name = 'accepts_requests') then
    if exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'lab_public_pages' and column_name = 'accept_requests') then
      execute 'update public.lab_public_pages set accept_requests = accepts_requests or accept_requests';
      execute 'alter table public.lab_public_pages drop column accepts_requests';
    else
      execute 'alter table public.lab_public_pages rename column accepts_requests to accept_requests';
    end if;
  end if;
end $$;

alter table public.lab_public_pages add column if not exists accept_requests boolean not null default false;
alter table public.lab_public_pages add column if not exists is_published boolean not null default false;
alter table public.lab_public_pages add column if not exists updated_at timestamptz not null default now();
alter table public.lab_public_pages add column if not exists description text;
alter table public.lab_public_pages add column if not exists working_hours jsonb;
alter table public.lab_public_pages add column if not exists whatsapp_phone text;

do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'lab_public_pages' and column_name = 'about') then
    execute 'update public.lab_public_pages set description = left(about, 600) where description is null and about is not null';
    execute 'alter table public.lab_public_pages drop column about';
  end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'lab_public_pages' and column_name = 'whatsapp') then
    execute $q$update public.lab_public_pages set whatsapp_phone = whatsapp
                where whatsapp_phone is null and whatsapp ~ '^01[0-9]{9}$'$q$;
    execute 'alter table public.lab_public_pages drop column whatsapp';
  end if;
end $$;

-- الأعمدة الجديدة: الهوية والتواصل والخدمات وفورم الطلب
alter table public.lab_public_pages add column if not exists tagline text;
alter table public.lab_public_pages add column if not exists phone text;
alter table public.lab_public_pages add column if not exists address text;
alter table public.lab_public_pages add column if not exists theme text not null default 'teal';
alter table public.lab_public_pages add column if not exists logo_path text;
alter table public.lab_public_pages add column if not exists intro_message text;
alter table public.lab_public_pages add column if not exists thank_you_message text;
alter table public.lab_public_pages add column if not exists services jsonb not null default '[]'::jsonb;
alter table public.lab_public_pages add column if not exists custom_fields jsonb not null default '[]'::jsonb;
alter table public.lab_public_pages add column if not exists form_options jsonb not null default '{}'::jsonb;
alter table public.lab_public_pages add column if not exists created_at timestamptz not null default now();

-- القيود: بنشيل القديم ونضيف من جديد. NOT VALID عشان أي صف قديم ما يوقفش الـ migration (الكتابة الجديدة بتتفحص).
alter table public.lab_public_pages drop constraint if exists lab_public_pages_slug_format;
alter table public.lab_public_pages add constraint lab_public_pages_slug_format
  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 40) not valid;
alter table public.lab_public_pages drop constraint if exists lab_public_pages_description_len;
alter table public.lab_public_pages add constraint lab_public_pages_description_len
  check (description is null or char_length(description) <= 600) not valid;
alter table public.lab_public_pages drop constraint if exists lab_public_pages_tagline_len;
alter table public.lab_public_pages add constraint lab_public_pages_tagline_len
  check (tagline is null or char_length(tagline) <= 90) not valid;
alter table public.lab_public_pages drop constraint if exists lab_public_pages_hours_shape;
alter table public.lab_public_pages add constraint lab_public_pages_hours_shape
  check (working_hours is null
         or (jsonb_typeof(working_hours) = 'array' and jsonb_array_length(working_hours) <= 7)) not valid;
alter table public.lab_public_pages drop constraint if exists lab_public_pages_whatsapp_format;
alter table public.lab_public_pages add constraint lab_public_pages_whatsapp_format
  check (whatsapp_phone is null or whatsapp_phone ~ '^01[0-9]{9}$') not valid;
alter table public.lab_public_pages drop constraint if exists lab_public_pages_phone_format;
alter table public.lab_public_pages add constraint lab_public_pages_phone_format
  check (phone is null or phone ~ '^0[0-9]{8,10}$') not valid;
alter table public.lab_public_pages drop constraint if exists lab_public_pages_address_len;
alter table public.lab_public_pages add constraint lab_public_pages_address_len
  check (address is null or char_length(address) <= 200) not valid;
alter table public.lab_public_pages drop constraint if exists lab_public_pages_theme_check;
alter table public.lab_public_pages add constraint lab_public_pages_theme_check
  check (theme in ('teal', 'ocean', 'violet', 'rose', 'amber', 'slate')) not valid;
alter table public.lab_public_pages drop constraint if exists lab_public_pages_logo_path_format;
alter table public.lab_public_pages add constraint lab_public_pages_logo_path_format
  check (logo_path is null or logo_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$') not valid;
alter table public.lab_public_pages drop constraint if exists lab_public_pages_messages_len;
alter table public.lab_public_pages add constraint lab_public_pages_messages_len
  check ((intro_message is null or char_length(intro_message) <= 300)
         and (thank_you_message is null or char_length(thank_you_message) <= 300)) not valid;
alter table public.lab_public_pages drop constraint if exists lab_public_pages_services_shape;
alter table public.lab_public_pages add constraint lab_public_pages_services_shape
  check (jsonb_typeof(services) = 'array' and jsonb_array_length(services) <= 30) not valid;
alter table public.lab_public_pages drop constraint if exists lab_public_pages_fields_shape;
alter table public.lab_public_pages add constraint lab_public_pages_fields_shape
  check (jsonb_typeof(custom_fields) = 'array' and jsonb_array_length(custom_fields) <= 8) not valid;
alter table public.lab_public_pages drop constraint if exists lab_public_pages_form_shape;
alter table public.lab_public_pages add constraint lab_public_pages_form_shape
  check (jsonb_typeof(form_options) = 'object') not valid;

create unique index if not exists lab_public_pages_slug_key on public.lab_public_pages (slug);

create or replace function public.lab_public_pages_guard()
returns trigger
language plpgsql
as $$
begin
  if public.is_reserved_slug(new.slug) then
    raise exception 'slug_reserved';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists lab_public_pages_guard on public.lab_public_pages;
create trigger lab_public_pages_guard
  before insert or update on public.lab_public_pages
  for each row execute function public.lab_public_pages_guard();

-- RLS: المالك بس، على معمله بس. anon مالوش أي صلاحية.
alter table public.lab_public_pages enable row level security;

drop policy if exists lab_public_pages_owner on public.lab_public_pages;
create policy lab_public_pages_owner on public.lab_public_pages
  for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

revoke all on public.lab_public_pages from anon, public;
grant select, insert, update, delete on public.lab_public_pages to authenticated;

-- ===== 3) طلبات الدكاترة =====
create table if not exists public.order_requests (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  status text not null default 'pending_review'
    check (status in ('pending_review', 'accepted', 'rejected', 'expired')),
  doctor_name text not null check (char_length(doctor_name) between 2 and 80),
  doctor_phone text not null check (doctor_phone ~ '^01[0-9]{9}$'),
  clinic_name text check (clinic_name is null or char_length(clinic_name) <= 80),
  patient_name text,
  work_type_code text,
  teeth text[] not null default '{}',
  pontics text[] not null default '{}',
  shade text not null default 'غير محدد' check (char_length(shade) <= 20),
  notes text check (notes is null or char_length(notes) <= 1000),
  due_date date,
  order_id uuid references public.orders(id) on delete set null,
  reviewed_by uuid,
  reviewed_at timestamptz,
  reject_reason text check (reject_reason is null or char_length(reject_reason) <= 300),
  files_finalized_at timestamptz,
  files_cleaned_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

-- شكل 037 كان بيلزم المريض ونوع الشغل والأسنان والتاريخ. دلوقتي كلهم اختياريين والمالك بيكمّلهم وقت القبول.
alter table public.order_requests alter column patient_name drop not null;
alter table public.order_requests alter column work_type_code drop not null;
alter table public.order_requests alter column due_date drop not null;
alter table public.order_requests alter column teeth set default '{}';
alter table public.order_requests drop constraint if exists order_requests_patient_name_check;
alter table public.order_requests add constraint order_requests_patient_name_check
  check (patient_name is null or char_length(patient_name) between 1 and 80) not valid;
alter table public.order_requests drop constraint if exists order_requests_teeth_check;
alter table public.order_requests add constraint order_requests_teeth_check
  check (cardinality(teeth) <= 32) not valid;

alter table public.order_requests add column if not exists patient_age smallint;
alter table public.order_requests add column if not exists services text[] not null default '{}';
alter table public.order_requests add column if not exists answers jsonb not null default '[]'::jsonb;
alter table public.order_requests add column if not exists ref_code text;

alter table public.order_requests drop constraint if exists order_requests_patient_age_check;
alter table public.order_requests add constraint order_requests_patient_age_check
  check (patient_age is null or patient_age between 0 and 120) not valid;
alter table public.order_requests drop constraint if exists order_requests_services_check;
alter table public.order_requests add constraint order_requests_services_check
  check (cardinality(services) <= 10) not valid;
alter table public.order_requests drop constraint if exists order_requests_answers_check;
alter table public.order_requests add constraint order_requests_answers_check
  check (jsonb_typeof(answers) = 'array' and jsonb_array_length(answers) <= 12) not valid;

create index if not exists order_requests_lab_status_idx on public.order_requests (lab_id, status, created_at desc);
create index if not exists order_requests_cleanup_idx on public.order_requests (status, expires_at);
create unique index if not exists order_requests_ref_key on public.order_requests (lab_id, ref_code) where ref_code is not null;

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

-- إشعارات المعمل: لو 037 ما اتطبقتش بنعملها بشكلها الأصلي. لو موجودة (وممكن 040 وسّعها) مش بنلمسها.
do $$
begin
  if to_regclass('public.lab_notifications') is null then
    create table public.lab_notifications (
      id uuid primary key default gen_random_uuid(),
      lab_id uuid not null references public.labs(id) on delete cascade,
      kind text not null check (kind in ('doctor_order')),
      title text not null,
      body text,
      ref_id uuid,
      read_at timestamptz,
      created_at timestamptz not null default now()
    );
    create index lab_notifications_lab_idx on public.lab_notifications (lab_id, read_at, created_at desc);
    alter table public.lab_notifications enable row level security;
    create policy lab_notifications_owner_select on public.lab_notifications
      for select to authenticated using (lab_id = public.current_lab_id() and public.is_owner());
    create policy lab_notifications_owner_update on public.lab_notifications
      for update to authenticated
      using (lab_id = public.current_lab_id() and public.is_owner())
      with check (lab_id = public.current_lab_id() and public.is_owner());
    revoke all on public.lab_notifications from anon, authenticated, public;
    grant select on public.lab_notifications to authenticated;
    grant update (read_at) on public.lab_notifications to authenticated;
  end if;
end $$;

-- RLS: المالك بس يقرا. الكتابة من الـ RPCs بس. الفني بيشوف الطلبات من السيرفر (من غير الموبايل).
alter table public.order_requests enable row level security;
alter table public.order_request_files enable row level security;
alter table public.public_submit_log enable row level security;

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

revoke all on public.order_requests from anon, authenticated, public;
revoke all on public.order_request_files from anon, authenticated, public;
revoke all on public.public_submit_log from anon, authenticated, public;

grant select on public.order_requests to authenticated;
grant update (status, order_id, reject_reason) on public.order_requests to authenticated;
grant select on public.order_request_files to authenticated;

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
  if (new.lab_id, new.doctor_name, new.doctor_phone, new.clinic_name, new.patient_name, new.patient_age,
      new.work_type_code, new.services, new.teeth, new.pontics, new.shade, new.notes, new.answers,
      new.due_date, new.ref_code, new.created_at, new.expires_at)
     is distinct from
     (old.lab_id, old.doctor_name, old.doctor_phone, old.clinic_name, old.patient_name, old.patient_age,
      old.work_type_code, old.services, old.teeth, old.pontics, old.shade, old.notes, old.answers,
      old.due_date, old.ref_code, old.created_at, old.expires_at) then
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

-- ===== 4) Storage =====
-- مرفقات الطلبات: bucket خاص مؤقت. مفيش policies: الرفع بـ signed URL من السيرفر، والقراءة بـ signed URL.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'order-request-files', 'order-request-files', false, 20971520,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/octet-stream', 'model/stl', 'application/sla']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- شعار المعمل في الصفحة العامة: bucket عام للقراءة. الرفع من السيرفر بس (service_role)، فمفيش policies.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lab-page-assets', 'lab-page-assets', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ===== 5) الباقة: basic وفوق، والمنتهية بترجع trial. لازم تطابق plans.ts: lab_public_page =====
create or replace function public.plan_allows_lab_page(p_plan text, p_expires date)
returns boolean
language sql
stable
as $$
  select coalesce(p_plan in ('basic', 'pro', 'enterprise'), false)
     and (p_expires is null or p_expires >= (now() at time zone 'Africa/Cairo')::date);
$$;

-- ===== 6) محتوى الصفحة (داخلي): whitelist صريح للحقول =====
create or replace function public.lab_page_payload(p_lab uuid, p_can_request boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  p public.lab_public_pages;
  l public.labs;
  v_services jsonb;
  v_fields jsonb;
begin
  select * into p from public.lab_public_pages where lab_id = p_lab;
  if not found then return null; end if;
  select * into l from public.labs where id = p_lab;
  if not found then return null; end if;

  -- السعر بيطلع بس لو المالك فعّل "ابتداءً من" للخدمة دي
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e ->> 'id',
           'name', e ->> 'name',
           'note', nullif(e ->> 'note', ''),
           'price_from', case when coalesce(e ->> 'show_price', 'false') = 'true'
                                   and jsonb_typeof(e -> 'price_from') = 'number'
                              then e -> 'price_from' end
         ) order by ord), '[]'::jsonb)
    into v_services
    from jsonb_array_elements(case when jsonb_typeof(p.services) = 'array' then p.services else '[]'::jsonb end)
         with ordinality as t(e, ord)
   where jsonb_typeof(e) = 'object' and coalesce(e ->> 'id', '') <> '' and coalesce(e ->> 'name', '') <> '';

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e ->> 'id',
           'label', e ->> 'label',
           'type', case when e ->> 'type' = 'choice' then 'choice' else 'text' end,
           'options', case when jsonb_typeof(e -> 'options') = 'array' then e -> 'options' else '[]'::jsonb end,
           'required', coalesce(e ->> 'required', 'false') = 'true'
         ) order by ord), '[]'::jsonb)
    into v_fields
    from jsonb_array_elements(case when jsonb_typeof(p.custom_fields) = 'array' then p.custom_fields else '[]'::jsonb end)
         with ordinality as t(e, ord)
   where jsonb_typeof(e) = 'object' and coalesce(e ->> 'id', '') <> '' and coalesce(e ->> 'label', '') <> '';

  return jsonb_build_object(
    'slug', p.slug,
    'name', l.name,
    'tagline', p.tagline,
    'description', p.description,
    'city', l.city,
    'governorate', l.governorate,
    'address', p.address,
    'phone', p.phone,
    'whatsapp', p.whatsapp_phone,
    'hours', p.working_hours,
    'theme', p.theme,
    'logo_path', p.logo_path,
    'services', v_services,
    'fields', v_fields,
    'form', case when jsonb_typeof(p.form_options) = 'object' then p.form_options else '{}'::jsonb end,
    'intro', p.intro_message,
    'thank_you', p.thank_you_message,
    'can_request', p_can_request and jsonb_array_length(v_services) > 0
  );
end;
$$;

revoke all on function public.lab_page_payload(uuid, boolean) from public, anon, authenticated;

-- ===== 7) الصفحة العامة: null لو مش منشورة أو المعمل موقوف أو الباقة مش بتفتحها =====
create or replace function public.get_public_lab_page(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  p public.lab_public_pages;
  l public.labs;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_slug) > 40 then
    return null;
  end if;
  select * into p from public.lab_public_pages where slug = p_slug and is_published;
  if not found then return null; end if;
  select * into l from public.labs where id = p.lab_id;
  if not found or l.suspended_at is not null or not public.plan_allows_lab_page(l.plan, l.plan_expires_at) then
    return null;
  end if;
  return public.lab_page_payload(p.lab_id, p.accept_requests);
end;
$$;

revoke all on function public.get_public_lab_page(text) from public;
grant execute on function public.get_public_lab_page(text) to anon, authenticated, service_role;

-- معاينة المالك لصفحته (حتى لو مش منشورة). بترجّع نفس الشكل + حالة النشر والباقة.
create or replace function public.get_my_lab_page_preview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_lab uuid := public.current_lab_id();
  p public.lab_public_pages;
  l public.labs;
  v_plan_ok boolean;
begin
  if v_lab is null or not public.is_owner() then return null; end if;
  select * into p from public.lab_public_pages where lab_id = v_lab;
  if not found then return null; end if;
  select * into l from public.labs where id = v_lab;
  v_plan_ok := public.plan_allows_lab_page(l.plan, l.plan_expires_at);
  return public.lab_page_payload(v_lab, p.accept_requests and v_plan_ok)
         || jsonb_build_object('is_published', p.is_published, 'plan_ok', v_plan_ok);
end;
$$;

revoke all on function public.get_my_lab_page_preview() from public, anon;
grant execute on function public.get_my_lab_page_preview() to authenticated;

-- السلاجز المنشورة (للـ sitemap). slugs بس.
create or replace function public.list_public_lab_slugs()
returns table (slug text, updated_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select p.slug, p.updated_at
    from public.lab_public_pages p
    join public.labs l on l.id = p.lab_id
   where p.is_published and l.suspended_at is null and public.plan_allows_lab_page(l.plan, l.plan_expires_at)
   order by p.updated_at desc
   limit 5000;
$$;

revoke all on function public.list_public_lab_slugs() from public;
grant execute on function public.list_public_lab_slugs() to anon, authenticated, service_role;

-- هل الـ slug متاح؟ (للمسجّلين). true لو فاضي أو بتاع معمله.
create or replace function public.slug_available(p_slug text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.current_lab_id() is null then return false; end if;
  if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_slug) not between 3 and 40 then
    return false;
  end if;
  if public.is_reserved_slug(p_slug) then return false; end if;
  return not exists (
    select 1 from public.lab_public_pages where slug = p_slug and lab_id <> public.current_lab_id()
  );
end;
$$;

revoke all on function public.slug_available(text) from public, anon;
grant execute on function public.slug_available(text) to authenticated;

-- ===== 8) الإرسال من الصفحة العامة (service_role بس، بعد الحماية من البوتات على السيرفر) =====
-- النسخة القديمة (037) بأعمدة ثابتة اتلغت
drop function if exists public.submit_order_request(text, text, text, text, text, text, text, text, text[], text[], text, text, date);

create or replace function public.submit_lab_page_request(
  p_slug text,
  p_ip_hash text,
  p_phone_hash text,
  p_payload jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  pg_row public.lab_public_pages;
  l public.labs;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_name text := btrim(coalesce(p_payload ->> 'doctor_name', ''));
  v_phone text := btrim(coalesce(p_payload ->> 'doctor_phone', ''));
  v_clinic text := nullif(btrim(coalesce(p_payload ->> 'clinic_name', '')), '');
  v_patient text := nullif(btrim(coalesce(p_payload ->> 'patient_name', '')), '');
  v_age_text text := nullif(btrim(coalesce(p_payload ->> 'patient_age', '')), '');
  v_age int;
  v_shade text := coalesce(nullif(btrim(coalesce(p_payload ->> 'shade', '')), ''), 'غير محدد');
  v_notes text := nullif(btrim(coalesce(p_payload ->> 'notes', '')), '');
  v_due_text text := nullif(btrim(coalesce(p_payload ->> 'due_date', '')), '');
  v_due date;
  v_service_ids text[];
  v_services text[] := '{}';
  v_teeth text[];
  v_answers jsonb := '[]'::jsonb;
  v_field jsonb;
  v_value text;
  v_id uuid;
  v_ref text;
  v_try int := 0;
begin
  if coalesce(length(p_ip_hash), 0) < 16 or coalesce(length(p_phone_hash), 0) < 16 then
    raise exception 'bad_request';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'bad_request';
  end if;

  select * into pg_row from public.lab_public_pages where slug = p_slug and is_published and accept_requests;
  if not found then raise exception 'requests_closed'; end if;
  select * into l from public.labs where id = pg_row.lab_id;
  if not found or l.suspended_at is not null or not public.plan_allows_lab_page(l.plan, l.plan_expires_at) then
    raise exception 'requests_closed';
  end if;

  -- بيانات الدكتور والمريض
  if char_length(v_name) not between 2 and 80 then raise exception 'bad_doctor_name'; end if;
  if v_phone !~ '^01[0-9]{9}$' then raise exception 'bad_doctor_phone'; end if;
  if v_clinic is not null and char_length(v_clinic) > 80 then raise exception 'bad_request'; end if;
  if v_patient is not null and char_length(v_patient) > 80 then raise exception 'bad_request'; end if;
  if v_age_text is not null then
    if v_age_text !~ '^[0-9]{1,3}$' then raise exception 'bad_patient_age'; end if;
    v_age := v_age_text::int;
    if v_age > 120 then raise exception 'bad_patient_age'; end if;
  end if;
  if char_length(v_shade) > 20 then raise exception 'bad_request'; end if;
  if v_notes is not null and char_length(v_notes) > 1000 then raise exception 'bad_request'; end if;

  -- الخدمات: لازم واحدة على الأقل من خدمات الصفحة نفسها. بنسجّل الاسم (snapshot).
  if coalesce(jsonb_typeof(p_payload -> 'services'), '') <> 'array' then raise exception 'bad_service'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_service_ids
    from jsonb_array_elements_text(p_payload -> 'services') as x;
  if cardinality(v_service_ids) = 0 or cardinality(v_service_ids) > 10 then raise exception 'bad_service'; end if;
  -- بترتيب الصفحة نفسها
  select coalesce(array_agg(left(e ->> 'name', 60) order by ord), '{}') into v_services
    from jsonb_array_elements(case when jsonb_typeof(pg_row.services) = 'array' then pg_row.services else '[]'::jsonb end)
         with ordinality as t(e, ord)
   where jsonb_typeof(e) = 'object' and e ->> 'id' = any (v_service_ids) and coalesce(e ->> 'name', '') <> '';
  if cardinality(v_services) <> cardinality(v_service_ids) then raise exception 'bad_service'; end if;

  -- الأسنان (اختياري): ترقيم FDI
  if p_payload ? 'teeth' and jsonb_typeof(p_payload -> 'teeth') = 'array' then
    select coalesce(array_agg(distinct x order by x), '{}') into v_teeth
      from jsonb_array_elements_text(p_payload -> 'teeth') as x;
  else
    v_teeth := '{}';
  end if;
  if cardinality(v_teeth) > 32 or exists (select 1 from unnest(v_teeth) t where t !~ '^[1-4][1-8]$') then
    raise exception 'bad_teeth';
  end if;

  -- ميعاد التسليم (اختياري): من النهارده لحد سنة
  if v_due_text is not null then
    if v_due_text !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'bad_due_date'; end if;
    begin
      v_due := v_due_text::date;
    exception when others then
      raise exception 'bad_due_date';
    end;
    if v_due < v_today or v_due > v_today + 365 then raise exception 'bad_due_date'; end if;
  end if;

  -- أسئلة المعمل: الإجباري لازم يتجاوب، والاختيار لازم يكون من الاختيارات
  for v_field in
    select e from jsonb_array_elements(pg_row.custom_fields) as e
     where jsonb_typeof(e) = 'object' and coalesce(e ->> 'id', '') <> ''
  loop
    select btrim(a ->> 'value') into v_value
      from jsonb_array_elements(case when jsonb_typeof(p_payload -> 'answers') = 'array'
                                     then p_payload -> 'answers' else '[]'::jsonb end) as a
     where jsonb_typeof(a) = 'object' and a ->> 'id' = v_field ->> 'id'
     limit 1;
    v_value := nullif(v_value, '');
    if v_value is null then
      if coalesce(v_field ->> 'required', 'false') = 'true' then raise exception 'missing_answer'; end if;
      continue;
    end if;
    if char_length(v_value) > 300 then raise exception 'bad_answer'; end if;
    if v_field ->> 'type' = 'choice' and not exists (
         select 1 from jsonb_array_elements_text(
                         case when jsonb_typeof(v_field -> 'options') = 'array' then v_field -> 'options' else '[]'::jsonb end
                       ) as o where o = v_value
       ) then
      raise exception 'bad_answer';
    end if;
    v_answers := v_answers || jsonb_build_array(jsonb_build_object('label', left(v_field ->> 'label', 80), 'value', v_value));
  end loop;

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

  -- رقم مرجعي من 6 أرقام للدكتور (فريد جوه المعمل)
  loop
    v_try := v_try + 1;
    v_ref := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from public.order_requests where lab_id = l.id and ref_code = v_ref);
    if v_try >= 8 then
      v_ref := lpad((floor(random() * 100000000))::bigint::text, 8, '0');
      exit;
    end if;
  end loop;

  insert into public.order_requests (
    lab_id, doctor_name, doctor_phone, clinic_name, patient_name, patient_age, services,
    teeth, shade, notes, due_date, answers, ref_code
  ) values (
    l.id, v_name, v_phone, v_clinic, v_patient, v_age, v_services,
    v_teeth, v_shade, v_notes, v_due, v_answers, v_ref
  ) returning id into v_id;

  -- إشعار للمالك. أي مشكلة فيه ما توقفش الطلب.
  begin
    insert into public.lab_notifications (lab_id, kind, title, body, ref_id)
    values (l.id, 'doctor_order', 'طلب جديد من صفحة المعمل',
            v_name || ' · ' || array_to_string(v_services, '، '), v_id);
  exception when others then
    null;
  end;

  return jsonb_build_object('id', v_id, 'lab_id', l.id, 'ref', v_ref);
end;
$$;

revoke all on function public.submit_lab_page_request(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_lab_page_request(text, text, text, jsonb) to service_role;

-- ===== 9) القبول: SECURITY INVOKER عمدًا. شغّال بصلاحية المالك فـ orders_enforce_plan_limit بيحسب الطلب =====
drop function if exists public.accept_order_request(uuid, uuid, boolean);

create or replace function public.accept_order_request(
  p_id uuid,
  p_doctor_id uuid,
  p_create_doctor boolean,
  p_patient_name text,
  p_work_type_code text,
  p_teeth text[],
  p_pontics text[],
  p_due_date date
) returns jsonb
language plpgsql
as $$
declare
  r public.order_requests;
  v_doctor uuid;
  v_order uuid;
  v_patient text;
  v_teeth text[];
  v_pontics text[];
  v_notes text;
  v_extra text := '';
  a jsonb;
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;

  select * into r from public.order_requests
   where id = p_id and lab_id = public.current_lab_id()
   for update;
  if not found then raise exception 'request_not_found'; end if;
  if r.status <> 'pending_review' then raise exception 'request_not_pending'; end if;

  v_patient := coalesce(nullif(btrim(coalesce(p_patient_name, '')), ''), r.patient_name);
  if v_patient is null or char_length(v_patient) > 80 then raise exception 'patient_required'; end if;

  if p_work_type_code is null or not exists (
       select 1 from public.work_types w where w.lab_id = r.lab_id and w.code = p_work_type_code and w.is_active
     ) then
    raise exception 'bad_work_type';
  end if;

  select coalesce(array_agg(distinct t order by t), '{}') into v_teeth
    from unnest(coalesce(p_teeth, r.teeth)) as t;
  if cardinality(v_teeth) = 0 then raise exception 'teeth_required'; end if;
  if cardinality(v_teeth) > 32 or exists (select 1 from unnest(v_teeth) t where t !~ '^[1-4][1-8]$') then
    raise exception 'bad_teeth';
  end if;
  -- أسنان الجسر (اللي بين الدعامتين): أسنان صحيحة ومش من الأسنان المختارة نفسها
  select coalesce(array_agg(distinct t order by t), '{}') into v_pontics
    from unnest(coalesce(p_pontics, '{}')) as t
   where t ~ '^[1-4][1-8]$' and not (t = any (v_teeth));

  if coalesce(p_due_date, r.due_date) is null then raise exception 'due_date_required'; end if;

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

  -- كل اللي الدكتور كتبه بيتنقل لملاحظات الطلب عشان مايضيعش
  if cardinality(r.services) > 0 then v_extra := v_extra || 'المطلوب: ' || array_to_string(r.services, '، ') || E'\n'; end if;
  if r.patient_age is not null then v_extra := v_extra || 'سن المريض: ' || r.patient_age || E'\n'; end if;
  for a in select * from jsonb_array_elements(coalesce(r.answers, '[]'::jsonb)) loop
    v_extra := v_extra || coalesce(a ->> 'label', '') || ': ' || coalesce(a ->> 'value', '') || E'\n';
  end loop;
  v_notes := left(btrim(coalesce(r.notes, '') || E'\n' || v_extra || 'طلب من صفحة المعمل'
                        || case when r.ref_code is not null then ' #' || r.ref_code else '' end), 2000);

  insert into public.orders (
    lab_id, doctor_id, patient_name, procedure_code, teeth, pontics, shade, kind, due_date, notes,
    source, confirmed_at, created_by
  ) values (
    r.lab_id, v_doctor, v_patient, p_work_type_code, v_teeth, v_pontics, r.shade, 'normal',
    coalesce(p_due_date, r.due_date), v_notes, 'doctor', now(), auth.uid()
  ) returning id into v_order;

  insert into public.order_events (order_id, lab_id, actor_id, from_status, to_status, note)
  values (v_order, r.lab_id, auth.uid(), null, 'receive', 'طلب من صفحة المعمل');

  update public.order_requests set status = 'accepted', order_id = v_order where id = r.id;

  return jsonb_build_object('order_id', v_order, 'doctor_id', v_doctor, 'lab_id', r.lab_id);
end;
$$;

revoke all on function public.accept_order_request(uuid, uuid, boolean, text, text, text[], text[], date) from public, anon;
grant execute on function public.accept_order_request(uuid, uuid, boolean, text, text, text[], text[], date) to authenticated;

create or replace function public.reject_order_request(p_id uuid, p_reason text default null)
returns void
language plpgsql
as $$
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  update public.order_requests
     set status = 'rejected',
         reject_reason = nullif(left(btrim(coalesce(p_reason, '')), 300), '')
   where id = p_id and lab_id = public.current_lab_id() and status = 'pending_review';
  if not found then raise exception 'request_not_pending'; end if;
end;
$$;

revoke all on function public.reject_order_request(uuid, text) from public, anon;
grant execute on function public.reject_order_request(uuid, text) to authenticated;

-- ===== 10) الانتهاء بعد 30 يوم + تنضيف سجل المحاولات (من الـ cron بـ service_role) =====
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

commit;

notify pgrst, 'reload schema';
