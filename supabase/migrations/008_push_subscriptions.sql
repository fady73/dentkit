-- إشعارات المتصفح/الموبايل لصفحة الطلب (/track/[token]).
-- الدكتور بيفعّل الإشعارات من صفحة الطلب، والاشتراك بيتربط بالطلب.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_order_idx on public.push_subscriptions (order_id);

alter table public.push_subscriptions enable row level security;

-- المعمل بس يشوف ويمسح اشتراكات طلباته
drop policy if exists push_subscriptions_lab on public.push_subscriptions;
create policy push_subscriptions_lab on public.push_subscriptions
  for all
  using (exists (
    select 1 from public.orders o
    where o.id = push_subscriptions.order_id and o.lab_id = public.current_lab_id()
  ))
  with check (exists (
    select 1 from public.orders o
    where o.id = push_subscriptions.order_id and o.lab_id = public.current_lab_id()
  ));

-- الدكتور (من غير تسجيل دخول) بيسجل اشتراكه بالتوكن السري بتاع الطلب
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
begin
  if length(coalesce(p_token, '')) < 32 then return false; end if;
  if length(coalesce(p_endpoint, '')) = 0 or length(coalesce(p_p256dh, '')) = 0 or length(coalesce(p_auth, '')) = 0 then
    return false;
  end if;

  select id into v_order from public.orders where track_token = p_token;
  if v_order is null then return false; end if;

  insert into public.push_subscriptions (order_id, endpoint, p256dh, auth)
  values (v_order, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set order_id = excluded.order_id, p256dh = excluded.p256dh, auth = excluded.auth;

  return true;
end;
$$;

revoke all on function public.save_push_subscription(text, text, text, text) from public;
grant execute on function public.save_push_subscription(text, text, text, text) to anon, authenticated;
