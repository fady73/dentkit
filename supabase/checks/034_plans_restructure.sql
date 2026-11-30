-- فحص 034: الباقات الجديدة وحدود الطلبات والمستخدمين.
-- شغّله بعد 034. بيتنفذ جوه transaction وبيتراجع في الآخر، فمفيش حاجة بتتغيّر.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع نتيجة "كل الفحوصات عدّت".
-- قبل الفحص شوف توزيع المعامل: select plan, count(*) from public.labs group by 1 order by 1;

begin;

do $$
declare
  n int;
  cons text;
begin
  select count(*) into n from public.labs where plan not in ('trial', 'basic', 'pro', 'enterprise');
  if n <> 0 then
    raise exception 'FAIL 1: فيه % معمل بمفتاح باقة قديم', n;
  end if;

  select pg_get_constraintdef(oid) into cons
  from pg_constraint
  where conrelid = 'public.labs'::regclass and conname = 'labs_plan_check';
  if cons is null or cons like '%starter%' or cons not like '%enterprise%' then
    raise exception 'FAIL 2: قيد labs_plan_check مش على المفاتيح الجديدة: %', cons;
  end if;

  if (select column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'labs' and column_name = 'plan') not like '%trial%' then
    raise exception 'FAIL 3: الـ default مش trial';
  end if;

  -- حدود المستخدمين
  if public.plan_users_limit('trial', null) <> 1
     or public.plan_users_limit('basic', null) <> 2
     or public.plan_users_limit('pro', null) <> 5
     or public.plan_users_limit('enterprise', null) is not null then
    raise exception 'FAIL 4: حدود المستخدمين مش 1/2/5/من غير حد';
  end if;

  -- باقة منتهية بترجع trial
  if public.plan_users_limit('pro', '2000-01-01') <> 1 then
    raise exception 'FAIL 5: الباقة المنتهية لازم ترجع لحد trial';
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'profiles_enforce_user_limit' and not tgisinternal) then
    raise exception 'FAIL 6: trigger حد المستخدمين مش موجود';
  end if;
end $$;

-- إعادة تفعيل فني فوق الحد لازم تترفض حتى من service_role (من خارج الواجهة)
do $$
declare
  x uuid;
  l uuid;
begin
  select p.id, p.lab_id into x, l from public.profiles p where p.role = 'technician' and p.active limit 1;
  if x is null then
    raise notice 'مفيش فني نشط، فحص حد المستخدمين اتخطى';
    return;
  end if;

  update public.labs set plan = 'trial', plan_expires_at = null where id = l;
  update public.profiles set active = false where id = x;

  set local role service_role;
  begin
    update public.profiles set active = true where id = x;
    raise exception 'FAIL 7: trigger حد المستخدمين سمح بإعادة تفعيل فني فوق الحد';
  exception when others then
    if sqlerrm <> 'plan_users_limit_reached' then
      raise;
    end if;
  end;
  reset role;
end $$;

select 'كل الفحوصات عدّت' as result;

rollback;
