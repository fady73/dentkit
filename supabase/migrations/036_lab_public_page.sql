-- 036: الصفحة العامة للمعمل /l/[slug].
-- لازم 033 و034 و035 يكونوا اتطبقوا قبله (is_owner وcolumns الإيقاف في labs).
--
-- القواعد:
--  * الصفحة بتطلع للزوار من function واحدة بتختار الحقول يدويًا (whitelist):
--    مفيش lab_id ولا دكاترة ولا طلبات ولا فلوس ولا portal_token ولا أسعار.
--  * الجدول نفسه مقفول على anon. المالك بس يقرا ويعدّل بتاع معمله.
--  * الصفحة مفتوحة لكل الباقات. استقبال الطلبات بيتفعّل في 037.

begin;

-- 1) الكلمات المحجوزة (لازم تطابق RESERVED_SLUGS في src/lib/public-page.ts)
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
    'sitemap', 'robots', 'static', 'public', 'null', 'undefined'
  ]);
$$;

-- 2) الجدول
create table if not exists public.lab_public_pages (
  lab_id uuid primary key references public.labs(id) on delete cascade,
  slug text not null,
  is_published boolean not null default false,
  accept_requests boolean not null default false,
  show_address boolean not null default true,
  show_hours boolean not null default true,
  show_work_types boolean not null default true,
  show_whatsapp boolean not null default true,
  description text,
  working_hours jsonb,
  whatsapp_phone text,
  updated_at timestamptz not null default now(),
  constraint lab_public_pages_slug_format
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 40),
  constraint lab_public_pages_description_len
    check (description is null or char_length(description) <= 300),
  constraint lab_public_pages_hours_shape
    check (working_hours is null
           or (jsonb_typeof(working_hours) = 'array' and jsonb_array_length(working_hours) <= 7)),
  constraint lab_public_pages_whatsapp_format
    check (whatsapp_phone is null or whatsapp_phone ~ '^01[0-9]{9}$')
);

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

-- 3) RLS: المالك بس، على معمله بس. anon مالوش أي صلاحية.
alter table public.lab_public_pages enable row level security;

drop policy if exists lab_public_pages_owner on public.lab_public_pages;
create policy lab_public_pages_owner on public.lab_public_pages
  for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

revoke all on public.lab_public_pages from anon;
revoke all on public.lab_public_pages from public;
grant select, insert, update, delete on public.lab_public_pages to authenticated;

-- 4) الباقة بتسمح باستقبال الطلبات (basic وفوق، والمنتهية بترجع trial). لازم تطابق plans.ts: doctor_intake
create or replace function public.plan_allows_doctor_intake(p_plan text, p_expires date)
returns boolean
language sql
immutable
as $$
  select case
    when p_plan = 'trial' then false
    when p_expires is not null and p_expires < (now() at time zone 'Africa/Cairo')::date then false
    else true
  end;
$$;

-- 5) الصفحة العامة: whitelist صريح. بترجع null لو الصفحة مش منشورة أو المعمل موقوف.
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
  v_types jsonb;
  v_can boolean;
  v_req jsonb;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_slug) > 40 then
    return null;
  end if;

  select * into p from public.lab_public_pages where slug = p_slug and is_published;
  if not found then return null; end if;

  select * into l from public.labs where id = p.lab_id;
  if not found or l.suspended_at is not null then return null; end if;

  if p.show_work_types then
    select coalesce(jsonb_agg(w.name order by w.sort_order, w.name), '[]'::jsonb)
      into v_types
      from public.work_types w
     where w.lab_id = p.lab_id and w.is_active;
  end if;

  v_can := p.accept_requests and public.plan_allows_doctor_intake(l.plan, l.plan_expires_at);

  -- أنواع الشغل اللي الفورم محتاجها (code + name). مفيش أسعار. بتظهر بس لو الاستقبال شغّال.
  if v_can then
    select coalesce(jsonb_agg(jsonb_build_object('code', w.code, 'name', w.name) order by w.sort_order, w.name), '[]'::jsonb)
      into v_req
      from public.work_types w
     where w.lab_id = p.lab_id and w.is_active;
  end if;

  return jsonb_build_object(
    'slug', p.slug,
    'name', l.name,
    'city', l.city,
    'governorate', l.governorate,
    'description', p.description,
    'address', case when p.show_address then l.address end,
    'hours', case when p.show_hours then p.working_hours end,
    'work_types', case when p.show_work_types then v_types end,
    'whatsapp', case when p.show_whatsapp then coalesce(nullif(p.whatsapp_phone, ''), l.phone) end,
    'can_request', v_can,
    'request_types', case when v_can then v_req end
  );
end;
$$;

revoke all on function public.get_public_lab_page(text) from public;
grant execute on function public.get_public_lab_page(text) to anon, authenticated, service_role;

-- 6) السلاجز المنشورة (للـ sitemap). slugs بس.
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
   where p.is_published and l.suspended_at is null
   order by p.updated_at desc
   limit 5000;
$$;

revoke all on function public.list_public_lab_slugs() from public;
grant execute on function public.list_public_lab_slugs() to anon, authenticated, service_role;

-- 7) هل الـ slug متاح؟ (للمسجّلين). true لو فاضي أو بتاع معمله.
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
    select 1 from public.lab_public_pages
     where slug = p_slug and lab_id <> public.current_lab_id()
  );
end;
$$;

revoke all on function public.slug_available(text) from public, anon;
grant execute on function public.slug_available(text) to authenticated;

notify pgrst, 'reload schema';

commit;
