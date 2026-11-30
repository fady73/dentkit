-- باقات الاشتراك: كل معمل ليه باقة وتاريخ انتهاء. التفعيل بيتم يدوي بعد التحويل (من لوحة الإدارة / SQL).

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'labs' and column_name = 'plan'
  ) then
    alter table public.labs
      add column plan text not null default 'starter' check (plan in ('starter', 'lab', 'pro'));
    alter table public.labs add column plan_expires_at date;
    -- كل المعامل الموجودة بتبدأ على باقة البداية (المجانية)
  end if;
end $$;

-- صاحب المعمل ما يقدرش يغيّر باقته بنفسه. التغيير بس من السيرفر/SQL Editor.
create or replace function public.labs_guard_plan()
returns trigger
language plpgsql
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.plan := 'starter';
    new.plan_expires_at := null;
  elsif new.plan is distinct from old.plan or new.plan_expires_at is distinct from old.plan_expires_at then
    raise exception 'تغيير الباقة من الإدارة بس';
  end if;
  return new;
end;
$$;

drop trigger if exists labs_guard_plan_trg on public.labs;
create trigger labs_guard_plan_trg
  before insert or update on public.labs
  for each row execute function public.labs_guard_plan();

-- باقة المعمل من رابط التتبع أو رابط كشف الدكتور (صفحات عامة من غير جلسة)
create or replace function public.lab_plan_by_track_token(p_token text)
returns table (plan text, plan_expires_at date)
language sql stable security definer set search_path = public
as $$
  select l.plan, l.plan_expires_at
  from public.orders o
  join public.labs l on l.id = o.lab_id
  where o.track_token = p_token
  limit 1
$$;

create or replace function public.lab_plan_by_portal_token(p_token text)
returns table (plan text, plan_expires_at date)
language sql stable security definer set search_path = public
as $$
  select l.plan, l.plan_expires_at
  from public.doctors d
  join public.labs l on l.id = d.lab_id
  where d.portal_token = p_token
  limit 1
$$;

revoke all on function public.lab_plan_by_track_token(text) from public;
revoke all on function public.lab_plan_by_portal_token(text) from public;
grant execute on function public.lab_plan_by_track_token(text) to anon, authenticated;
grant execute on function public.lab_plan_by_portal_token(text) to anon, authenticated;
