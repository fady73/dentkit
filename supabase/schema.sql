-- معمل: قاعدة البيانات
-- شغّل الملف ده مرة واحدة على مشروع Supabase فاضي (SQL Editor).

-- ============ الجداول ============

create table if not exists public.labs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  city text not null default 'أسيوط',
  phone text,
  address text,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  lab_id uuid not null references public.labs(id) on delete cascade,
  full_name text not null,
  email text,
  role text not null check (role in ('owner', 'technician')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  number int,
  name text not null,
  clinic text,
  phone text not null,
  delivery_address text,
  note text,
  created_at timestamptz not null default now(),
  unique (lab_id, number)
);

create table if not exists public.catalog_items (
  lab_id uuid not null references public.labs(id) on delete cascade,
  code text not null,
  name text not null,
  default_price numeric(10,2) not null default 0 check (default_price >= 0),
  active boolean not null default true,
  sort int not null default 0,
  primary key (lab_id, code)
);

create table if not exists public.doctor_prices (
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  lab_id uuid not null references public.labs(id) on delete cascade,
  code text not null,
  price numeric(10,2) not null check (price >= 0),
  updated_at timestamptz not null default now(),
  primary key (doctor_id, code),
  foreign key (lab_id, code) references public.catalog_items(lab_id, code) on delete cascade
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  number int,
  doctor_id uuid not null references public.doctors(id),
  patient_name text not null,
  procedure_code text not null,
  teeth text[] not null check (cardinality(teeth) >= 1),
  pontics text[] not null default '{}',
  shade text not null default 'غير محدد',
  material text,
  margin text,
  finish text,
  kind text not null default 'normal' check (kind in ('normal', 'remake', 'repair')),
  parent_id uuid references public.orders(id),
  status text not null default 'receive'
    check (status in ('receive', 'design', 'manufacture', 'ready', 'delivered')),
  received_on date not null default ((now() at time zone 'Africa/Cairo')::date),
  due_date date not null,
  delivered_on date,
  cancelled_at timestamptz,
  price numeric(10,2) not null default 0 check (price >= 0),
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lab_id, number)
);

create table if not exists public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  lab_id uuid not null references public.labs(id) on delete cascade,
  actor_id uuid references auth.users(id),
  from_status text,
  to_status text,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.order_files (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  path text not null,
  name text not null,
  size_bytes int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  amount numeric(10,2) not null check (amount > 0),
  method text not null check (method in ('cash', 'transfer', 'instapay')),
  paid_on date not null default ((now() at time zone 'Africa/Cairo')::date),
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.whatsapp_settings (
  lab_id uuid primary key references public.labs(id) on delete cascade,
  on_order_created boolean not null default true,
  on_ready boolean not null default true,
  on_month_end boolean not null default false
);

create table if not exists public.whatsapp_accounts (
  lab_id uuid primary key references public.labs(id) on delete cascade,
  waba_id text not null,
  phone_number_id text not null,
  display_phone text,
  access_token_enc text not null,
  connected_at timestamptz not null default now()
);

create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  doctor_id uuid references public.doctors(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  kind text not null check (kind in ('order_received', 'order_ready', 'month_balance', 'custom')),
  body text not null,
  template_name text,
  template_params text[] not null default '{}',
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

-- ============ دوال مساعدة ============

create or replace function public.current_lab_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select lab_id from public.profiles where id = auth.uid() and active
$$;

create or replace function public.is_owner()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and active and role = 'owner'
  )
$$;

-- سعر الطبيب للبند، ولو مفيش يرجع سعر المعمل الافتراضي. الفني يقدر يستدعيها
-- من غير ما يقرأ جدول الأسعار.
create or replace function public.resolve_price(p_doctor uuid, p_code text)
returns numeric
language sql stable security definer set search_path = public
as $$
  select coalesce(
    (select dp.price
       from public.doctor_prices dp
       join public.doctors d on d.id = dp.doctor_id
      where dp.doctor_id = p_doctor
        and dp.code = p_code
        and d.lab_id = public.current_lab_id()),
    (select ci.default_price
       from public.catalog_items ci
       join public.doctors d on d.id = p_doctor
      where ci.lab_id = d.lab_id
        and ci.code = p_code
        and d.lab_id = public.current_lab_id()),
    0)
$$;

-- ============ Triggers ============

-- أرقام متسلسلة لكل معمل: الطلبات A-1001 والأطباء 1 2 3...
create or replace function public.assign_numbers()
returns trigger
language plpgsql
as $$
begin
  if new.number is null then
    if tg_table_name = 'doctors' then
      select coalesce(max(number), 0) + 1 into new.number
        from public.doctors where lab_id = new.lab_id;
    elsif tg_table_name = 'orders' then
      select coalesce(max(number), 1000) + 1 into new.number
        from public.orders where lab_id = new.lab_id;
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists doctors_assign_number on public.doctors;
create trigger doctors_assign_number before insert on public.doctors
  for each row execute function public.assign_numbers();

drop trigger if exists orders_assign_number on public.orders;
create trigger orders_assign_number before insert on public.orders
  for each row execute function public.assign_numbers();

-- قواعد الطلب اللي لازم تتطبق على السيرفر مش بس في الواجهة
create or replace function public.orders_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  stages text[] := array['receive', 'design', 'manufacture', 'ready', 'delivered'];
  owner boolean := public.is_owner();
begin
  if new.price is distinct from old.price and not owner then
    raise exception 'الأسعار لصاحب المعمل بس';
  end if;

  if new.status is distinct from old.status then
    if old.cancelled_at is not null then
      raise exception 'الطلب ملغى، مفيش تغيير حالة';
    end if;
    if array_position(stages, new.status) < array_position(stages, old.status) and not owner then
      raise exception 'الرجوع لحالة أقدم لصاحب المعمل بس';
    end if;
    new.delivered_on := case when new.status = 'delivered'
      then (now() at time zone 'Africa/Cairo')::date else null end;
  end if;

  if new.cancelled_at is distinct from old.cancelled_at and old.status = 'delivered' then
    raise exception 'الطلب دخل الفاتورة. سجّل إشعار دائن من فاتورة الشهر.';
  end if;

  new.updated_at := now();
  return new;
end
$$;

drop trigger if exists orders_guard_trg on public.orders;
create trigger orders_guard_trg before update on public.orders
  for each row execute function public.orders_guard();

-- أول مرة يتعمل معمل: الكتالوج الافتراضي وإعدادات الواتساب
create or replace function public.seed_new_lab()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.catalog_items (lab_id, code, name, default_price, sort) values
    (new.id, 'crown_zirconia', 'تاج زركونيا', 1800, 1),
    (new.id, 'temp_crown', 'تاج مؤقت', 450, 2),
    (new.id, 'inlay', 'حشوة', 600, 3),
    (new.id, 'veneer', 'فينير', 1500, 4),
    (new.id, 'bridge', 'كوبري', 1600, 5),
    (new.id, 'implant', 'زرعة', 2800, 6),
    (new.id, 'partial_denture', 'طقم جزئي', 3200, 7),
    (new.id, 'full_denture', 'طقم كامل', 4500, 8),
    (new.id, 'ortho_appliance', 'جهاز تقويم', 2500, 9),
    (new.id, 'other', 'أخرى', 0, 10);
  insert into public.whatsapp_settings (lab_id) values (new.id);
  return new;
end
$$;

drop trigger if exists labs_seed on public.labs;
create trigger labs_seed after insert on public.labs
  for each row execute function public.seed_new_lab();

-- صاحب المعمل: لما يعمل حساب بـ lab_name بيتعمل معمل جديد وهو أوله.
-- الفنيين بيتضافوا من صفحة المستخدمين (service role) وما بيتعملوش من هنا،
-- عشان حد يسجّل من بره ما يقدرش يدخل معمل غيره.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  new_lab uuid;
begin
  if new.raw_user_meta_data ? 'lab_name' then
    insert into public.labs (name, city, phone)
    values (
      new.raw_user_meta_data->>'lab_name',
      coalesce(nullif(new.raw_user_meta_data->>'city', ''), 'أسيوط'),
      new.raw_user_meta_data->>'phone'
    )
    returning id into new_lab;

    insert into public.profiles (id, lab_id, full_name, email, role)
    values (
      new.id,
      new_lab,
      coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), new.email),
      new.email,
      'owner'
    );
  end if;
  return new;
end
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ RLS ============

alter table public.labs enable row level security;
alter table public.profiles enable row level security;
alter table public.doctors enable row level security;
alter table public.catalog_items enable row level security;
alter table public.doctor_prices enable row level security;
alter table public.orders enable row level security;
alter table public.order_events enable row level security;
alter table public.order_files enable row level security;
alter table public.payments enable row level security;
alter table public.whatsapp_settings enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.whatsapp_accounts enable row level security;

-- labs
drop policy if exists labs_select on public.labs;
create policy labs_select on public.labs for select to authenticated
  using (id = public.current_lab_id());
drop policy if exists labs_update on public.labs;
create policy labs_update on public.labs for update to authenticated
  using (id = public.current_lab_id() and public.is_owner())
  with check (id = public.current_lab_id() and public.is_owner());

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (lab_id = public.current_lab_id() or id = auth.uid());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using ((lab_id = public.current_lab_id() and public.is_owner()) or id = auth.uid())
  with check ((lab_id = public.current_lab_id() and public.is_owner()) or id = auth.uid());

-- doctors: الكل يشوف ويضيف ويعدّل بياناته
drop policy if exists doctors_all on public.doctors;
create policy doctors_all on public.doctors for all to authenticated
  using (lab_id = public.current_lab_id())
  with check (lab_id = public.current_lab_id());

-- catalog
drop policy if exists catalog_select on public.catalog_items;
create policy catalog_select on public.catalog_items for select to authenticated
  using (lab_id = public.current_lab_id());
drop policy if exists catalog_write on public.catalog_items;
create policy catalog_write on public.catalog_items for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

-- doctor prices: صاحب المعمل بس
drop policy if exists doctor_prices_owner on public.doctor_prices;
create policy doctor_prices_owner on public.doctor_prices for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

-- orders: الكل يشوف ويضيف ويحدّث (المنع للسعر والرجوع في الـ trigger)
drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders for select to authenticated
  using (lab_id = public.current_lab_id());
drop policy if exists orders_insert on public.orders;
create policy orders_insert on public.orders for insert to authenticated
  with check (lab_id = public.current_lab_id());
drop policy if exists orders_update on public.orders;
create policy orders_update on public.orders for update to authenticated
  using (lab_id = public.current_lab_id())
  with check (lab_id = public.current_lab_id());

drop policy if exists order_events_select on public.order_events;
create policy order_events_select on public.order_events for select to authenticated
  using (lab_id = public.current_lab_id());
drop policy if exists order_events_insert on public.order_events;
create policy order_events_insert on public.order_events for insert to authenticated
  with check (lab_id = public.current_lab_id());

drop policy if exists order_files_all on public.order_files;
create policy order_files_all on public.order_files for all to authenticated
  using (lab_id = public.current_lab_id())
  with check (lab_id = public.current_lab_id());

-- الدفعات والحسابات: صاحب المعمل بس
drop policy if exists payments_owner on public.payments;
create policy payments_owner on public.payments for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

-- الإعدادات يقراها الكل (الفني لما ينقل طلب لجاهز لازم النظام يعرف المفتاح مفتوح)، ويعدّلها صاحب المعمل بس
drop policy if exists wa_settings_owner on public.whatsapp_settings;
drop policy if exists wa_settings_select on public.whatsapp_settings;
create policy wa_settings_select on public.whatsapp_settings for select to authenticated
  using (lab_id = public.current_lab_id());
drop policy if exists wa_settings_write on public.whatsapp_settings;
create policy wa_settings_write on public.whatsapp_settings for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

drop policy if exists wa_messages_select on public.whatsapp_messages;
create policy wa_messages_select on public.whatsapp_messages for select to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner());
drop policy if exists wa_messages_insert on public.whatsapp_messages;
create policy wa_messages_insert on public.whatsapp_messages for insert to authenticated
  with check (lab_id = public.current_lab_id());
drop policy if exists wa_messages_update on public.whatsapp_messages;
create policy wa_messages_update on public.whatsapp_messages for update to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

-- ============ ملفات المسح والصور ============
-- المسار: <lab_id>/<order_id>/<اسم الملف>

insert into storage.buckets (id, name, public)
values ('order-files', 'order-files', false)
on conflict (id) do nothing;

drop policy if exists order_files_read on storage.objects;
create policy order_files_read on storage.objects for select to authenticated
  using (bucket_id = 'order-files' and (storage.foldername(name))[1] = public.current_lab_id()::text);

drop policy if exists order_files_upload on storage.objects;
create policy order_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'order-files' and (storage.foldername(name))[1] = public.current_lab_id()::text);

drop policy if exists order_files_delete on storage.objects;
create policy order_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'order-files' and (storage.foldername(name))[1] = public.current_lab_id()::text);
