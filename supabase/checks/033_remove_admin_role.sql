-- فحص 033: دور admin اتشال من المعمل.
-- شغّله بعد 033. بيتنفذ جوه transaction وبيتراجع، فمفيش حاجة بتتغيّر.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع نتيجة "كل الفحوصات عدّت".

begin;

do $$
declare
  n int;
begin
  select count(*) into n from public.profiles where role = 'admin';
  if n <> 0 then
    raise exception 'FAIL 1: لسه فيه % مستخدم بدور admin', n;
  end if;

  begin
    update public.profiles set role = 'admin' where id = (select id from public.profiles limit 1);
    raise exception 'FAIL 2: قيد الدور لسه بيقبل admin';
  exception when check_violation then
    null;
  end;

  if to_regprocedure('public.is_lab_owner()') is not null then
    raise exception 'FAIL 3: is_lab_owner() لسه موجودة';
  end if;
end $$;

create temp table _chk on commit drop as
select
  t.id as tech_id,
  (select o.id from public.profiles o where o.lab_id = t.lab_id and o.role = 'owner' and o.active limit 1) as owner_id
from public.profiles t
where t.role = 'technician' and t.active
limit 1;

grant select on _chk to authenticated;

-- ===== الفني =====
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select tech_id from _chk), 'role', 'authenticated')::text,
  true
);

do $$
declare
  n int;
  r text;
begin
  if not exists (select 1 from _chk) then
    raise exception 'مفيش فني نشط في الداتابيز. أضف فني الأول وشغّل الفحص تاني.';
  end if;

  if public.is_owner() then
    raise exception 'FAIL 4: is_owner() رجعت صح للفني';
  end if;

  update public.profiles set role = 'owner' where id = (select tech_id from _chk);
  select role into r from public.profiles where id = (select tech_id from _chk);
  if r <> 'technician' then
    raise exception 'FAIL 5: الفني رقّى نفسه لـ %', r;
  end if;

  update public.profiles set active = false where id <> (select tech_id from _chk);
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL 6: الفني عدّل حالة % مستخدم', n;
  end if;

  delete from public.profiles where id <> (select tech_id from _chk);
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL 7: الفني مسح % مستخدم', n;
  end if;
end $$;

-- ===== صاحب المعمل =====
select set_config(
  'request.jwt.claims',
  json_build_object('sub', coalesce((select owner_id from _chk), (select tech_id from _chk)), 'role', 'authenticated')::text,
  true
);

do $$
declare
  n int;
begin
  if (select owner_id from _chk) is null then
    raise notice 'مفيش صاحب معمل نشط، فحص المالك اتخطى';
    return;
  end if;

  if not public.is_owner() then
    raise exception 'FAIL 8: is_owner() رجعت غلط لصاحب المعمل';
  end if;

  update public.profiles set active = active where id = (select tech_id from _chk);
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'FAIL 9: صاحب المعمل ميقدرش يعدّل بيانات الفني (% صف)', n;
  end if;
end $$;

select 'كل الفحوصات عدّت' as result;

rollback;
