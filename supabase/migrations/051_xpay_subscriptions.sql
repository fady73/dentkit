-- XPay webhook fulfilment. The session and event IDs make retries harmless.
create table if not exists public.xpay_webhook_events (
  event_id text primary key,
  received_at timestamptz not null default now()
);

create table if not exists public.xpay_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  session_id text not null unique,
  event_id text not null unique references public.xpay_webhook_events(event_id),
  lab_id uuid not null references public.labs(id) on delete restrict,
  plan text not null check (plan = 'pro'),
  months integer not null check (months = 1),
  amount_minor integer not null check (amount_minor > 0),
  currency text not null check (currency = 'EGP'),
  payment_intent_id text,
  paid_at timestamptz not null default now()
);

alter table public.xpay_webhook_events enable row level security;
alter table public.xpay_subscription_payments enable row level security;

create or replace function public.fulfill_xpay_subscription(
  p_event_id text,
  p_session_id text,
  p_lab_id uuid,
  p_plan text,
  p_months integer,
  p_amount_minor integer,
  p_currency text,
  p_payment_intent_id text default null
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lab public.labs%rowtype;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_base date;
  v_expires date;
begin
  if p_plan <> 'pro' or p_months <> 1 or p_amount_minor <> 80000 or p_currency <> 'EGP' then
    raise exception 'invalid subscription payment';
  end if;

  insert into public.xpay_webhook_events (event_id) values (p_event_id)
  on conflict do nothing;
  if not found then return false; end if;

  -- A session is also a stable fulfilment key, even if a provider ever emits
  -- more than one event ID for the same paid checkout.
  if exists (select 1 from public.xpay_subscription_payments where session_id = p_session_id) then
    return false;
  end if;

  select * into v_lab from public.labs where id = p_lab_id for update;
  if not found then raise exception 'lab not found'; end if;

  v_base := case when v_lab.plan = p_plan and v_lab.plan_expires_at >= v_today then v_lab.plan_expires_at else v_today end;
  v_expires := (v_base + make_interval(months => p_months))::date;

  insert into public.xpay_subscription_payments (session_id, event_id, lab_id, plan, months, amount_minor, currency, payment_intent_id)
  values (p_session_id, p_event_id, p_lab_id, p_plan, p_months, p_amount_minor, p_currency, p_payment_intent_id);

  update public.labs
  set plan = p_plan,
      plan_started_at = case when plan = p_plan and plan_expires_at >= v_today then coalesce(plan_started_at, v_today) else v_today end,
      plan_expires_at = v_expires,
      plan_cancel_requested_at = null
  where id = p_lab_id;

  return true;
end;
$$;

revoke all on function public.fulfill_xpay_subscription(text, text, uuid, text, integer, integer, text, text) from public, anon, authenticated;
