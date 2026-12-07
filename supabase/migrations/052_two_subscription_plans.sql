-- DentKit now exposes two plans: trial (free) and pro (800 EGP/month).
begin;
update public.labs set plan = 'pro' where plan in ('basic', 'enterprise');
alter table public.labs drop constraint if exists labs_plan_check;
alter table public.labs add constraint labs_plan_check check (plan in ('trial', 'pro'));
create or replace function public.orders_enforce_plan_limit() returns trigger language plpgsql as $$
declare v_plan text; v_expires date; v_created timestamptz; v_today date := (now() at time zone 'Africa/Cairo')::date; v_anchor date; v_start date; v_end date; v_count int;
begin
  if coalesce(auth.role(), '') = 'service_role' or current_user in ('postgres', 'supabase_admin') then return new; end if;
  select plan, plan_expires_at, created_at into v_plan, v_expires, v_created from public.labs where id = new.lab_id;
  if not found or (v_plan = 'pro' and v_expires is not null and v_expires >= v_today) then return new; end if;
  perform pg_advisory_xact_lock(hashtext('orders_limit:' || new.lab_id::text));
  v_anchor := (v_created at time zone 'Africa/Cairo')::date; v_start := v_anchor + (greatest(0, v_today - v_anchor) / 30) * 30; v_end := v_start + 30;
  select count(*) into v_count from public.orders where lab_id = new.lab_id and received_on >= v_start and received_on < v_end;
  if v_count >= 10 then raise exception 'plan_limit_reached'; end if; return new;
end $$;
create or replace function public.plan_users_limit(p_plan text, p_expires date) returns int language sql stable as $$ select case when p_plan = 'pro' and p_expires is not null and p_expires >= (now() at time zone 'Africa/Cairo')::date then 5 else 1 end $$;
create or replace function public.plan_allows_doctor_intake(p_plan text, p_expires date) returns boolean language sql stable as $$ select p_plan = 'pro' and p_expires is not null and p_expires >= (now() at time zone 'Africa/Cairo')::date $$;
create or replace function public.plan_allows_lab_page(p_plan text, p_expires date) returns boolean language sql stable as $$ select p_plan = 'pro' and p_expires is not null and p_expires >= (now() at time zone 'Africa/Cairo')::date $$;
commit;
notify pgrst, 'reload schema';
