-- المرحلة 1 (1): أنواع الشغل لكل معمل + التسعير التلقائي + عزل الأسعار عن الفني على مستوى قاعدة البيانات.
--
-- لازم 026 يكون اتنفذ قبله. شغّل الملف ده مرة واحدة في SQL Editor، وبعدها انشر الكود الجديد.
-- الكود القديم مش هيشتغل بعد الملف ده (orders.price و orders.cost اتنقلوا لجدول order_pricing).
--
-- اللي بيحصل:
--  1) work_types: أنواع الشغل (الاسم، طريقة الحساب بالسن/الحالة/الفك، ظاهر ولا لأ، الترتيب).
--     الأسعار الافتراضية في work_type_pricing (لصاحب المعمل بس).
--     بيتنسخ من catalog_items بنفس الأكواد، فالطلبات القديمة وأسعار الدكاترة ما بتتأثرش.
--     catalog_items بتفضل زي ما هي كجدول قديم ومبقاش الكود بيقراها.
--  2) orders.quantity: الكمية بتتحسب في قاعدة البيانات (أسنان / حالة / فكوك).
--  3) order_pricing: سعر الوحدة والكمية والإجمالي والتكلفة. صاحب المعمل بس يقراه ويكتب فيه.
--     الفني ما بيشوفش أي سعر حتى لو سأل الـ API مباشرة.
--  4) الطلبات القديمة بتتنقل بسعرها زي ما هو (pricing_mode = legacy) من غير ما يتغيّر.

begin;

-- ============ 1) أنواع الشغل ============

create table if not exists public.work_types (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  code text not null,
  name text not null check (char_length(name) between 1 and 60),
  unit_type text not null default 'per_tooth' check (unit_type in ('per_tooth', 'per_case', 'per_jaw')),
  -- الكوبري: الأسنان "الجسر" بين الدعامتين تتحسب وحدة كمان
  include_pontics boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (lab_id, code)
);

create index if not exists work_types_lab_sort_idx on public.work_types (lab_id, sort_order);

create table if not exists public.work_type_pricing (
  work_type_id uuid primary key references public.work_types(id) on delete cascade,
  lab_id uuid not null references public.labs(id) on delete cascade,
  default_price numeric(10,2) not null default 0 check (default_price >= 0)
);

alter table public.work_types enable row level security;
alter table public.work_type_pricing enable row level security;

drop policy if exists work_types_select on public.work_types;
create policy work_types_select on public.work_types for select to authenticated
  using (lab_id = public.current_lab_id());

drop policy if exists work_types_write on public.work_types;
create policy work_types_write on public.work_types for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

-- الأسعار الافتراضية لصاحب المعمل بس
drop policy if exists work_type_pricing_owner on public.work_type_pricing;
create policy work_type_pricing_owner on public.work_type_pricing for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

-- النوع اللي اتستخدم في طلبات ما يتمسحش (يتعطّل بس). المسح بالـ cascade من حذف معمل كامل مسموح.
create or replace function public.work_types_guard_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if pg_trigger_depth() > 1 then
    return old;
  end if;
  if exists (select 1 from public.orders o where o.lab_id = old.lab_id and o.procedure_code = old.code) then
    raise exception 'النوع ده مستخدم في طلبات. عطّله بدل ما تمسحه.';
  end if;
  return old;
end
$$;

drop trigger if exists work_types_guard_delete_trg on public.work_types;
create trigger work_types_guard_delete_trg before delete on public.work_types
  for each row execute function public.work_types_guard_delete();

-- نسخ الكتالوج الحالي بنفس الأكواد
insert into public.work_types (lab_id, code, name, unit_type, include_pontics, is_active, sort_order)
select
  ci.lab_id,
  ci.code,
  ci.name,
  case ci.code
    when 'full_denture' then 'per_jaw'
    when 'partial_denture' then 'per_jaw'
    when 'ortho_appliance' then 'per_jaw'
    when 'other' then 'per_case'
    else 'per_tooth'
  end,
  ci.code = 'bridge',
  ci.active,
  ci.sort
from public.catalog_items ci
on conflict (lab_id, code) do nothing;

insert into public.work_type_pricing (work_type_id, lab_id, default_price)
select wt.id, wt.lab_id, ci.default_price
from public.work_types wt
join public.catalog_items ci on ci.lab_id = wt.lab_id and ci.code = wt.code
on conflict (work_type_id) do nothing;

-- الأنواع الجديدة للمعامل القديمة: بتتضاف بسعر صفر والمالك يحدد سعرها
insert into public.work_types (lab_id, code, name, unit_type, include_pontics, is_active, sort_order)
select l.id, d.code, d.name, d.unit_type, false, true, d.sort_order
from public.labs l
cross join (values
  ('emax', 'إيماكس', 'per_tooth', 11),
  ('pfm', 'بورسلين على معدن', 'per_tooth', 12),
  ('full_metal', 'معدن كامل', 'per_tooth', 13),
  ('post_core', 'Post & Core', 'per_tooth', 14),
  ('flexible_denture', 'طقم مرن', 'per_jaw', 15),
  ('night_guard', 'Night Guard', 'per_jaw', 16)
) as d(code, name, unit_type, sort_order)
on conflict (lab_id, code) do nothing;

insert into public.work_type_pricing (work_type_id, lab_id, default_price)
select wt.id, wt.lab_id, 0
from public.work_types wt
where not exists (select 1 from public.work_type_pricing p where p.work_type_id = wt.id);

-- "أخرى" تفضل آخر القائمة
update public.work_types set sort_order = 100 where code = 'other' and sort_order = 10;

-- أسعار الدكاترة كانت مربوطة بالكتالوج القديم، نربطها بأنواع الشغل
do $$
declare
  r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.doctor_prices'::regclass
      and con.contype = 'f'
      and con.confrelid = 'public.catalog_items'::regclass
  loop
    execute format('alter table public.doctor_prices drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.doctor_prices drop constraint if exists doctor_prices_work_type_fkey;
alter table public.doctor_prices
  add constraint doctor_prices_work_type_fkey
  foreign key (lab_id, code) references public.work_types(lab_id, code) on delete cascade;

-- ============ 2) الكمية ============

-- بالسن: عدد الأسنان (+ الجسر لو النوع بيحسبه). بالحالة: 1. بالفك: عدد الفكوك المختارة (1 أو 2).
create or replace function public.order_quantity(
  p_unit_type text,
  p_include_pontics boolean,
  p_teeth text[],
  p_pontics text[]
)
returns int
language sql
immutable
as $$
  select greatest(1, case p_unit_type
    when 'per_case' then 1
    when 'per_jaw' then (
      select count(distinct case when left(t, 1) in ('1', '2', '5', '6') then 'upper' else 'lower' end)
      from unnest(coalesce(p_teeth, '{}'::text[])) as t
    )::int
    else cardinality(coalesce(p_teeth, '{}'::text[]))
      + case when p_include_pontics then cardinality(coalesce(p_pontics, '{}'::text[])) else 0 end
  end)
$$;

alter table public.orders add column if not exists quantity int not null default 1 check (quantity >= 1);

-- تحديث الكمية للطلبات القديمة من غير ما نلمس triggers (updated_at والإشعارات)
alter table public.orders disable trigger user;

update public.orders o
set quantity = public.order_quantity(
  coalesce(wt.unit_type, 'per_tooth'),
  coalesce(wt.include_pontics, false),
  o.teeth,
  o.pontics
)
from public.work_types wt
where wt.lab_id = o.lab_id and wt.code = o.procedure_code;

alter table public.orders enable trigger user;

create or replace function public.orders_set_quantity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unit text;
  v_pontics boolean;
begin
  select wt.unit_type, wt.include_pontics
    into v_unit, v_pontics
    from public.work_types wt
   where wt.lab_id = new.lab_id and wt.code = new.procedure_code;

  new.quantity := public.order_quantity(
    coalesce(v_unit, 'per_tooth'),
    coalesce(v_pontics, false),
    new.teeth,
    new.pontics
  );
  return new;
end
$$;

drop trigger if exists orders_set_quantity_trg on public.orders;
create trigger orders_set_quantity_trg
  before insert or update of teeth, pontics, procedure_code on public.orders
  for each row execute function public.orders_set_quantity();

-- ============ 3) تسعير الطلب (لصاحب المعمل بس) ============

create table if not exists public.order_pricing (
  order_id uuid primary key references public.orders(id) on delete cascade,
  lab_id uuid not null references public.labs(id) on delete cascade,
  unit_price numeric(10,2) not null default 0 check (unit_price >= 0),
  total_price numeric(10,2) not null default 0 check (total_price >= 0),
  cost numeric(10,2) not null default 0 check (cost >= 0),
  -- auto: الكمية × سعر الوحدة. manual: صاحب المعمل كتب الإجمالي بإيده. legacy: طلب قديم بسعره الإجمالي.
  pricing_mode text not null default 'auto' check (pricing_mode in ('auto', 'manual', 'legacy')),
  price_note text,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create index if not exists order_pricing_lab_idx on public.order_pricing (lab_id);

alter table public.order_pricing enable row level security;

drop policy if exists order_pricing_owner on public.order_pricing;
create policy order_pricing_owner on public.order_pricing for all to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

-- نقل الأسعار والتكلفة الحالية من orders (مرة واحدة، آمن لو الملف اتشغّل تاني)
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'price'
  ) then
    insert into public.order_pricing (order_id, lab_id, unit_price, total_price, cost, pricing_mode)
    select o.id, o.lab_id, o.price, o.price, o.cost, 'legacy'
    from public.orders o
    on conflict (order_id) do nothing;
  end if;
end $$;

-- حساب السعر. داخلية: بتتنادى من triggers ومن الدوال تحت بس.
create or replace function public.compute_order_pricing(p_order uuid, p_force boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  o record;
  v_existing text;
  v_unit numeric(10,2);
  v_total numeric(10,2);
  v_mode text;
  v_note text;
begin
  select id, lab_id, doctor_id, procedure_code, quantity, kind
    into o
    from public.orders
   where id = p_order;
  if not found then
    return;
  end if;

  select pricing_mode into v_existing from public.order_pricing where order_id = p_order;
  if v_existing in ('manual', 'legacy') and not p_force then
    return;
  end if;

  -- سعر الدكتور لو موجود، وإلا السعر الافتراضي
  v_unit := coalesce(
    (select dp.price
       from public.doctor_prices dp
      where dp.doctor_id = o.doctor_id and dp.code = o.procedure_code),
    (select wp.default_price
       from public.work_types wt
       join public.work_type_pricing wp on wp.work_type_id = wt.id
      where wt.lab_id = o.lab_id and wt.code = o.procedure_code),
    0
  );

  if v_existing is null and o.kind <> 'normal' then
    -- إعادة تصنيع أو إصلاح: بسعر صفر لحد ما صاحب المعمل يغيّره
    v_mode := 'manual';
    v_total := 0;
    v_note := 'إعادة أو إصلاح: السعر صفر لحد ما تغيّره';
  else
    v_mode := 'auto';
    v_total := round(v_unit * o.quantity, 2);
    v_note := null;
  end if;

  insert into public.order_pricing (order_id, lab_id, unit_price, total_price, pricing_mode, price_note, updated_by)
  values (o.id, o.lab_id, v_unit, v_total, v_mode, v_note, auth.uid())
  on conflict (order_id) do update
    set unit_price = excluded.unit_price,
        total_price = excluded.total_price,
        pricing_mode = excluded.pricing_mode,
        price_note = excluded.price_note,
        updated_by = excluded.updated_by,
        updated_at = now();
end
$$;

revoke all on function public.compute_order_pricing(uuid, boolean) from public, anon, authenticated;

create or replace function public.orders_pricing_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.compute_order_pricing(new.id);
  return new;
end
$$;

drop trigger if exists orders_pricing_ins_trg on public.orders;
create trigger orders_pricing_ins_trg
  after insert on public.orders
  for each row execute function public.orders_pricing_after_insert();

-- لو الأسنان أو النوع أو الدكتور اتغيّروا، السعر التلقائي يتحسب من جديد (اليدوي والقديم ما بيتلمسوش)
create or replace function public.orders_pricing_after_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.compute_order_pricing(new.id);
  return new;
end
$$;

drop trigger if exists orders_pricing_upd_trg on public.orders;
create trigger orders_pricing_upd_trg
  after update on public.orders
  for each row
  when (
    old.quantity is distinct from new.quantity
    or old.procedure_code is distinct from new.procedure_code
    or old.doctor_id is distinct from new.doctor_id
  )
  execute function public.orders_pricing_after_update();

-- السعر اليدوي: لصاحب المعمل بس
create or replace function public.set_order_pricing(p_order uuid, p_total numeric, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'الأسعار لصاحب المعمل بس';
  end if;
  if not exists (select 1 from public.orders where id = p_order and lab_id = public.current_lab_id()) then
    raise exception 'الطلب مش موجود';
  end if;
  if p_total is null or p_total < 0 or p_total > 1000000 then
    raise exception 'السعر مش صحيح';
  end if;

  perform public.compute_order_pricing(p_order);

  update public.order_pricing
     set total_price = round(p_total, 2),
         pricing_mode = 'manual',
         price_note = nullif(left(coalesce(p_note, ''), 200), ''),
         updated_by = auth.uid(),
         updated_at = now()
   where order_id = p_order;
end
$$;

-- رجوع للحساب التلقائي (الكمية × سعر الوحدة)
create or replace function public.reset_order_pricing(p_order uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'الأسعار لصاحب المعمل بس';
  end if;
  if not exists (select 1 from public.orders where id = p_order and lab_id = public.current_lab_id()) then
    raise exception 'الطلب مش موجود';
  end if;

  perform public.compute_order_pricing(p_order, true);
end
$$;

revoke all on function public.set_order_pricing(uuid, numeric, text) from public, anon;
revoke all on function public.reset_order_pricing(uuid) from public, anon;
grant execute on function public.set_order_pricing(uuid, numeric, text) to authenticated;
grant execute on function public.reset_order_pricing(uuid) to authenticated;

-- ============ 4) الدوال والـ triggers اللي كانت بتقرا السعر أو الكتالوج القديم ============

-- orders_guard من غير فحص السعر (السعر مبقاش في جدول الطلبات)
create or replace function public.orders_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  stages text[] := array['receive', 'design', 'manufacture', 'ready', 'delivered'];
  owner boolean := public.is_owner();
begin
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

-- الفني كان بيقدر ينادي resolve_price ويشوف السعر. اتشالت، والتسعير بقى في triggers.
drop function if exists public.resolve_price(uuid, text);

-- معمل جديد: 16 نوع شغل افتراضي (الأسعار صفر للأنواع الجديدة والمالك يحددها)
create or replace function public.seed_new_lab()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  with seeded as (
    insert into public.work_types (lab_id, code, name, unit_type, include_pontics, sort_order)
    values
      (new.id, 'crown_zirconia', 'زركونيا', 'per_tooth', false, 1),
      (new.id, 'emax', 'إيماكس', 'per_tooth', false, 2),
      (new.id, 'pfm', 'بورسلين على معدن', 'per_tooth', false, 3),
      (new.id, 'full_metal', 'معدن كامل', 'per_tooth', false, 4),
      (new.id, 'temp_crown', 'مؤقت', 'per_tooth', false, 5),
      (new.id, 'veneer', 'فينير', 'per_tooth', false, 6),
      (new.id, 'inlay', 'Inlay/Onlay', 'per_tooth', false, 7),
      (new.id, 'post_core', 'Post & Core', 'per_tooth', false, 8),
      (new.id, 'bridge', 'كوبري', 'per_tooth', true, 9),
      (new.id, 'implant', 'زرعة', 'per_tooth', false, 10),
      (new.id, 'full_denture', 'طقم كامل', 'per_jaw', false, 11),
      (new.id, 'partial_denture', 'طقم جزئي', 'per_jaw', false, 12),
      (new.id, 'flexible_denture', 'طقم مرن', 'per_jaw', false, 13),
      (new.id, 'night_guard', 'Night Guard', 'per_jaw', false, 14),
      (new.id, 'ortho_appliance', 'جهاز تقويم', 'per_jaw', false, 15),
      (new.id, 'other', 'أخرى', 'per_case', false, 100)
    returning id, code
  )
  insert into public.work_type_pricing (work_type_id, lab_id, default_price)
  select s.id, new.id,
    case s.code
      when 'crown_zirconia' then 1800
      when 'temp_crown' then 450
      when 'inlay' then 600
      when 'veneer' then 1500
      when 'bridge' then 1600
      when 'implant' then 2800
      when 'partial_denture' then 3200
      when 'full_denture' then 4500
      when 'ortho_appliance' then 2500
      else 0
    end
  from seeded s;

  insert into public.whatsapp_settings (lab_id) values (new.id);
  return new;
end
$$;

-- تتبع الطلب (رابط عام): اسم النوع من work_types
create or replace function public.get_order_tracking(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'lab_name', l.name,
    'lab_phone', l.phone,
    'doctor_name', d.name,
    'number', o.number,
    'status', o.status,
    'cancelled', o.cancelled_at is not null,
    'kind', o.kind,
    'procedure', coalesce(c.name, o.procedure_code),
    'teeth', o.teeth,
    'shade', o.shade,
    'received_on', o.received_on,
    'due_date', o.due_date,
    'delivered_on', o.delivered_on,
    'events', coalesce((
      select jsonb_agg(
        jsonb_build_object('to_status', e.to_status, 'at', e.created_at)
        order by e.created_at
      )
      from public.order_events e
      where e.order_id = o.id and e.to_status is not null
    ), '[]'::jsonb)
  )
  from public.orders o
  join public.labs l on l.id = o.lab_id
  join public.doctors d on d.id = o.doctor_id
  left join public.work_types c on c.lab_id = o.lab_id and c.code = o.procedure_code
  where length(p_token) >= 32 and o.track_token = p_token;
$$;

revoke all on function public.get_order_tracking(text) from public;
grant execute on function public.get_order_tracking(text) to anon, authenticated;

-- بوابة الدكتور: السعر من order_pricing، والاسم من work_types
create or replace function public.get_doctor_portal(p_token text, p_month text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  doc public.doctors%rowtype;
  v_month text;
  v_start date;
  v_end date;
begin
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;

  select * into doc from public.doctors where portal_token = p_token;
  if not found then
    return null;
  end if;

  v_month := case
    when p_month ~ '^\d{4}-(0[1-9]|1[0-2])$' then p_month
    else to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM')
  end;
  v_start := (v_month || '-01')::date;
  v_end := (v_start + interval '1 month')::date;

  return jsonb_build_object(
    'month', v_month,
    'lab_name', (select l.name from public.labs l where l.id = doc.lab_id),
    'lab_phone', (select l.phone from public.labs l where l.id = doc.lab_id),
    'doctor', jsonb_build_object('name', doc.name, 'clinic', doc.clinic, 'number', doc.number),
    'month_orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'number', o.number,
        'patient', array_to_string((regexp_split_to_array(trim(regexp_replace(coalesce(o.patient_name, ''), '\s+', ' ', 'g')), ' '))[1:2], ' '),
        'procedure', coalesce(c.name, o.procedure_code),
        'teeth', o.teeth,
        'shade', o.shade,
        'delivered_on', o.delivered_on,
        'quantity', o.quantity,
        'unit_price', coalesce(op.unit_price, 0),
        'pricing_mode', coalesce(op.pricing_mode, 'legacy'),
        'price', coalesce(op.total_price, 0)
      ) order by o.delivered_on, o.number)
      from public.orders o
      left join public.work_types c on c.lab_id = o.lab_id and c.code = o.procedure_code
      left join public.order_pricing op on op.order_id = o.id
      where o.doctor_id = doc.id and o.status = 'delivered' and o.cancelled_at is null
        and o.delivered_on >= v_start and o.delivered_on < v_end
    ), '[]'::jsonb),
    'month_payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'amount', p.amount, 'paid_on', p.paid_on, 'method', p.method
      ) order by p.paid_on, p.created_at)
      from public.payments p
      where p.doctor_id = doc.id and p.paid_on >= v_start and p.paid_on < v_end
    ), '[]'::jsonb),
    'open_orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'number', o.number,
        'patient', array_to_string((regexp_split_to_array(trim(regexp_replace(coalesce(o.patient_name, ''), '\s+', ' ', 'g')), ' '))[1:2], ' '),
        'procedure', coalesce(c.name, o.procedure_code),
        'teeth', o.teeth,
        'status', o.status,
        'due_date', o.due_date,
        'track_token', o.track_token
      ) order by o.due_date, o.number)
      from public.orders o
      left join public.work_types c on c.lab_id = o.lab_id and c.code = o.procedure_code
      where o.doctor_id = doc.id and o.status <> 'delivered' and o.cancelled_at is null
    ), '[]'::jsonb),
    'all_orders', coalesce((
      select jsonb_agg(jsonb_build_object('price', coalesce(op.total_price, 0), 'delivered_on', o.delivered_on))
      from public.orders o
      left join public.order_pricing op on op.order_id = o.id
      where o.doctor_id = doc.id and o.status = 'delivered' and o.cancelled_at is null
        and o.delivered_on is not null
    ), '[]'::jsonb),
    'all_payments', coalesce((
      select jsonb_agg(jsonb_build_object('amount', p.amount, 'paid_on', p.paid_on))
      from public.payments p
      where p.doctor_id = doc.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_doctor_portal(text, text) from public;
grant execute on function public.get_doctor_portal(text, text) to anon, authenticated;

-- فورم الحالات العام: أنواع الشغل الظاهرة من work_types
create or replace function public.get_lab_case_form(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  lab public.labs%rowtype;
  v_allowed boolean;
begin
  if p_token is null or length(p_token) < 8 then
    return null;
  end if;

  select * into lab
  from public.labs
  where intake_slug = p_token or intake_token = p_token;
  if not found then
    return null;
  end if;

  v_allowed := lab.plan = 'pro'
    and (lab.plan_expires_at is null or lab.plan_expires_at >= (now() at time zone 'Africa/Cairo')::date);

  if not v_allowed then
    return jsonb_build_object(
      'lab_name', lab.name,
      'allowed', false,
      'has_doctors', false,
      'catalog', '[]'::jsonb
    );
  end if;

  return jsonb_build_object(
    'lab_name', lab.name,
    'allowed', true,
    'has_doctors', exists (select 1 from public.doctors d where d.lab_id = lab.id),
    'catalog', coalesce((
      select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name) order by c.sort_order, c.name)
      from public.work_types c
      where c.lab_id = lab.id and c.is_active
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_lab_case_form(text) from public;
grant execute on function public.get_lab_case_form(text) to anon, authenticated;

-- ============ 5) مسح الأعمدة القديمة: بعد كده الفني مفيش حاجة اسمها سعر قدامه ============

alter table public.orders drop column if exists price;
alter table public.orders drop column if exists cost;

commit;

notify pgrst, 'reload schema';
