-- سجل محاولات الإشعارات: كل إرسال بيتسجل (اتبعت / فشل / مفيش جهاز مفعّل)
-- عشان نعرف ليه إشعار ما وصلش.
-- لازم migration 008, 009 يكونوا اتنفذوا قبله.

create table if not exists public.push_log (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs(id) on delete cascade,
  doctor_id uuid references public.doctors(id) on delete cascade,
  order_id uuid references public.orders(id) on delete cascade,
  kind text not null check (kind in ('order_status', 'payment_reminder')),
  result text not null check (result in ('sent', 'failed', 'no_subscription')),
  status_code int,
  detail text,
  created_at timestamptz not null default now()
);

create index if not exists push_log_lab_idx on public.push_log (lab_id, created_at desc);
create index if not exists push_log_doctor_idx on public.push_log (doctor_id, created_at desc);

alter table public.push_log enable row level security;

drop policy if exists push_log_lab on public.push_log;
create policy push_log_lab on public.push_log
  for all
  using (lab_id = public.current_lab_id())
  with check (lab_id = public.current_lab_id());

-- الاشتراك من صفحة الطلب بيتسجل كمان على الدكتور نفسه،
-- عشان يوصله تحديث كل طلباته (مش الطلب اللي فعّل منه بس).
create or replace function public.save_push_subscription(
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
  v_order uuid;
  v_doctor uuid;
begin
  if length(coalesce(p_token, '')) < 32 then return false; end if;
  if length(coalesce(p_endpoint, '')) = 0 or length(coalesce(p_p256dh, '')) = 0 or length(coalesce(p_auth, '')) = 0 then
    return false;
  end if;

  select id, doctor_id into v_order, v_doctor from public.orders where track_token = p_token;
  if v_order is null then return false; end if;

  insert into public.push_subscriptions (order_id, endpoint, p256dh, auth)
  values (v_order, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set order_id = excluded.order_id, p256dh = excluded.p256dh, auth = excluded.auth;

  if v_doctor is not null then
    insert into public.doctor_push_subscriptions (doctor_id, endpoint, p256dh, auth)
    values (v_doctor, p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update
      set doctor_id = excluded.doctor_id, p256dh = excluded.p256dh, auth = excluded.auth;
  end if;

  return true;
end;
$$;
