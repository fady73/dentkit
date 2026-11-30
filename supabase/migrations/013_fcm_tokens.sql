-- الإشعارات بقت بتتبعت عن طريق Firebase Cloud Messaging (مشروع blog23-167417).
-- التوكن بتاع FCM بيتخزن في fcm_token. الأعمدة القديمة (endpoint/p256dh/auth) بقت اختيارية
-- عشان الاشتراكات الجديدة متحتاجهاش.
-- لازم migration 008, 009, 011 يكونوا اتنفذوا قبله.

alter table public.push_subscriptions
  alter column endpoint drop not null,
  alter column p256dh drop not null,
  alter column auth drop not null,
  add column if not exists fcm_token text;

create unique index if not exists push_subscriptions_fcm_token_key on public.push_subscriptions (fcm_token);

alter table public.doctor_push_subscriptions
  alter column endpoint drop not null,
  alter column p256dh drop not null,
  alter column auth drop not null,
  add column if not exists fcm_token text;

create unique index if not exists doctor_push_subscriptions_fcm_token_key on public.doctor_push_subscriptions (fcm_token);

-- اشتراك من صفحة الطلب: بيتسجل على الطلب، وكمان على الدكتور عشان يوصله كل طلباته
create or replace function public.save_fcm_subscription(p_token text, p_fcm text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order uuid;
  v_doctor uuid;
begin
  if length(coalesce(p_token, '')) < 32 then return false; end if;
  if length(coalesce(p_fcm, '')) < 20 then return false; end if;

  select id, doctor_id into v_order, v_doctor from public.orders where track_token = p_token;
  if v_order is null then return false; end if;

  insert into public.push_subscriptions (order_id, fcm_token)
  values (v_order, p_fcm)
  on conflict (fcm_token) do update set order_id = excluded.order_id;

  if v_doctor is not null then
    insert into public.doctor_push_subscriptions (doctor_id, fcm_token)
    values (v_doctor, p_fcm)
    on conflict (fcm_token) do update set doctor_id = excluded.doctor_id;
  end if;

  return true;
end;
$$;

revoke all on function public.save_fcm_subscription(text, text) from public;
grant execute on function public.save_fcm_subscription(text, text) to anon, authenticated;

-- اشتراك من صفحة حساب الدكتور
create or replace function public.save_doctor_fcm_subscription(p_token text, p_fcm text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doctor uuid;
begin
  if length(coalesce(p_token, '')) < 32 then return false; end if;
  if length(coalesce(p_fcm, '')) < 20 then return false; end if;

  select id into v_doctor from public.doctors where portal_token = p_token;
  if v_doctor is null then return false; end if;

  insert into public.doctor_push_subscriptions (doctor_id, fcm_token)
  values (v_doctor, p_fcm)
  on conflict (fcm_token) do update set doctor_id = excluded.doctor_id;

  return true;
end;
$$;

revoke all on function public.save_doctor_fcm_subscription(text, text) from public;
grant execute on function public.save_doctor_fcm_subscription(text, text) to anon, authenticated;
