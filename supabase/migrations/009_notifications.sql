-- إشعارات الدكتور على مستوى الحساب (من بوابة الدكتور) + إعدادات تذكير الفلوس المتأخرة.
-- لازم migration 007 (portal_token) و 008 (push_subscriptions) يكونوا اتنفذوا قبله.

-- اشتراكات الدكتور من صفحة الحساب: بتوصله إشعارات كل طلباته وتذكيرات الدفع
create table if not exists public.doctor_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index if not exists doctor_push_subscriptions_doctor_idx on public.doctor_push_subscriptions (doctor_id);

alter table public.doctor_push_subscriptions enable row level security;

drop policy if exists doctor_push_subscriptions_lab on public.doctor_push_subscriptions;
create policy doctor_push_subscriptions_lab on public.doctor_push_subscriptions
  for all
  using (exists (
    select 1 from public.doctors d
    where d.id = doctor_push_subscriptions.doctor_id and d.lab_id = public.current_lab_id()
  ))
  with check (exists (
    select 1 from public.doctors d
    where d.id = doctor_push_subscriptions.doctor_id and d.lab_id = public.current_lab_id()
  ));

create or replace function public.save_doctor_push_subscription(
  p_token text,
  p_endpoint text,
  p_p256dh text,
  p_auth text
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doctor uuid;
begin
  if length(coalesce(p_token, '')) < 32 then return false; end if;
  if length(coalesce(p_endpoint, '')) = 0 or length(coalesce(p_p256dh, '')) = 0 or length(coalesce(p_auth, '')) = 0 then
    return false;
  end if;

  select id into v_doctor from public.doctors where portal_token = p_token;
  if v_doctor is null then return false; end if;

  insert into public.doctor_push_subscriptions (doctor_id, endpoint, p256dh, auth)
  values (v_doctor, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set doctor_id = excluded.doctor_id, p256dh = excluded.p256dh, auth = excluded.auth;

  return true;
end;
$$;

revoke all on function public.save_doctor_push_subscription(text, text, text, text) from public;
grant execute on function public.save_doctor_push_subscription(text, text, text, text) to anon, authenticated;

-- إعدادات الإشعارات لكل معمل
create table if not exists public.notification_settings (
  lab_id uuid primary key references public.labs(id) on delete cascade,
  payment_reminders boolean not null default false,
  overdue_months int not null default 1 check (overdue_months between 1 and 6),
  repeat_days int not null default 7 check (repeat_days between 1 and 60),
  min_balance numeric(12, 2) not null default 0 check (min_balance >= 0),
  updated_at timestamptz not null default now()
);

alter table public.notification_settings enable row level security;

drop policy if exists notification_settings_owner on public.notification_settings;
create policy notification_settings_owner on public.notification_settings
  for all
  using (lab_id = public.current_lab_id() and public.is_owner())
  with check (lab_id = public.current_lab_id() and public.is_owner());

-- آخر مرة اتبعت للدكتور تذكير دفع (عشان منكررش قبل المدة المحددة)
alter table public.doctors add column if not exists last_payment_reminder_at timestamptz;
