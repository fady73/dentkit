-- إشعار حالة الطلب من Supabase نفسها: أي تغيير في orders.status
-- بيكلّم الـ Edge Function «order-push» عن طريق pg_net.
-- لازم migration 011 يكون اتنفذ قبله، والـ Edge Function تكون اتنشرت.

create extension if not exists pg_net with schema extensions;

-- سر بين الـ trigger والـ Edge Function، متخزن في Vault بس (محدش بيشوفه)
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'push_webhook_secret') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
      'push_webhook_secret'
    );
  end if;
end $$;

-- الـ Edge Function بتقرا السر بالـ service role عشان تقارنه بالهيدر
create or replace function public.push_webhook_secret()
returns text
language sql
security definer
set search_path = public
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'push_webhook_secret' limit 1;
$$;

revoke all on function public.push_webhook_secret() from public, anon, authenticated;
grant execute on function public.push_webhook_secret() to service_role;

create or replace function public.notify_order_status_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
begin
  if new.status is not distinct from old.status or new.cancelled_at is not null then
    return new;
  end if;

  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret' limit 1;
  if v_secret is null then return new; end if;

  perform net.http_post(
    url := 'https://lijzfixcawdsgcpahvdx.supabase.co/functions/v1/order-push',
    body := jsonb_build_object('order_id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret)
  );
  return new;
exception when others then
  -- فشل الإشعار ما يوقفش تحديث الطلب
  return new;
end;
$$;

drop trigger if exists orders_status_push on public.orders;
create trigger orders_status_push
  after update of status on public.orders
  for each row execute function public.notify_order_status_push();
