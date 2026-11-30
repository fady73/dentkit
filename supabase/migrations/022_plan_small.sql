-- باقة «الصغير»: 300 ج.م، 40 طلب، مستخدمين. الحدود لازم تفضل زي PLAN_LIMITS في src/lib/plans.ts.

-- Postgres بيخزّن القيد كـ plan = ANY (ARRAY[...]) مش "plan in"، فبنمسحه بالاسم وعلى عمود plan.
alter table public.labs drop constraint if exists labs_plan_check;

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
    where con.conrelid = 'public.labs'::regclass
      and con.contype = 'c'
      and att.attname = 'plan'
  loop
    execute format('alter table public.labs drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.labs
  add constraint labs_plan_check check (plan in ('starter', 'small', 'lab', 'pro'));

create or replace function public.orders_enforce_plan_limit()
returns trigger
language plpgsql
as $$
declare
  v_plan text;
  v_expires date;
  v_created timestamptz;
  v_limit int;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_anchor date;
  v_start date;
  v_end date;
  v_count int;
begin
  if coalesce(auth.role(), '') = 'service_role' or current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  select plan, plan_expires_at, created_at
    into v_plan, v_expires, v_created
    from public.labs
   where id = new.lab_id;
  if not found then
    return new;
  end if;

  if v_plan <> 'starter' and v_expires is not null and v_expires < v_today then
    v_plan := 'starter';
  end if;

  v_limit := case v_plan
    when 'starter' then 10
    when 'small' then 40
    when 'lab' then 100
    else null
  end;
  if v_limit is null then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('orders_limit:' || new.lab_id::text));

  v_anchor := (v_created at time zone 'Africa/Cairo')::date;
  v_start := v_anchor + (greatest(0, v_today - v_anchor) / 30) * 30;
  v_end := v_start + 30;

  select count(*) into v_count
    from public.orders
   where lab_id = new.lab_id
     and received_on >= v_start
     and received_on < v_end;

  if v_count >= v_limit then
    raise exception 'plan_limit_reached';
  end if;

  return new;
end;
$$;
