-- فحص 032: الفني ميقدرش يقرا بيانات الدكاترة، والأدمن ميقدرش يغيّر الأدوار.
-- شغّله في SQL Editor بعد 031 و032. بيتنفذ جوه transaction وبيتراجع في الآخر، فمفيش حاجة بتتغيّر.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع نتيجة "كل الفحوصات عدّت".
-- محتاج في الداتابيز فني نشط واحد على الأقل. الأدمن اختياري (لو مفيش، فحوصاته بتتخطى).

begin;

create temp table _chk on commit drop as
select
  t.id as tech_id,
  t.lab_id,
  (select o.id from public.profiles o where o.lab_id = t.lab_id and o.role = 'owner' and o.active limit 1) as owner_id,
  (select a.id from public.profiles a where a.lab_id = t.lab_id and a.role = 'admin' and a.active limit 1) as admin_id,
  (select count(*) from public.doctors d where d.lab_id = t.lab_id) as doctors_count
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
  cols text[];
  r text;
begin
  if not exists (select 1 from _chk) then
    raise exception 'مفيش فني نشط في الداتابيز. أضف فني الأول وشغّل الفحص تاني.';
  end if;

  select count(*) into n from public.doctors;
  if n <> 0 then
    raise exception 'FAIL 1: الفني قرا % صف من doctors', n;
  end if;

  select count(*) into n from (select portal_token, phone, delivery_address from public.doctors) x;
  if n <> 0 then
    raise exception 'FAIL 2: الفني قرا portal_token أو phone أو delivery_address من doctors (% صف)', n;
  end if;

  select count(*) into n from public.doctors_directory;
  if n <> (select doctors_count from _chk) then
    raise exception 'FAIL 3: الفني بيشوف % دكتور في doctors_directory والمفروض %', n, (select doctors_count from _chk);
  end if;

  select array_agg(column_name::text order by column_name) into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'doctors_directory';
  if cols is distinct from array['id', 'name'] then
    raise exception 'FAIL 4: أعمدة doctors_directory لازم تبقى id وname بس، والموجود: %', cols;
  end if;

  begin
    execute 'select phone from public.doctors_directory limit 1';
    raise exception 'FAIL 5: doctors_directory بترجّع phone';
  exception when undefined_column then
    null;
  end;

  begin
    execute 'select portal_token from public.doctors_directory limit 1';
    raise exception 'FAIL 6: doctors_directory بترجّع portal_token';
  exception when undefined_column then
    null;
  end;

  -- الفني يرقّي نفسه: الـ trigger لازم يثبّت الدور
  update public.profiles set role = 'owner' where id = (select tech_id from _chk);
  select role into r from public.profiles where id = (select tech_id from _chk);
  if r <> 'technician' then
    raise exception 'FAIL 7: الفني قدر يغيّر دوره لـ %', r;
  end if;

  update public.profiles set active = false where id <> (select tech_id from _chk);
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL 8: الفني عدّل حالة % مستخدم', n;
  end if;

  delete from public.profiles where id <> (select tech_id from _chk);
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL 9: الفني مسح % مستخدم', n;
  end if;
end $$;

-- ===== الأدمن (لو موجود) =====
select set_config(
  'request.jwt.claims',
  json_build_object('sub', coalesce((select admin_id from _chk), (select tech_id from _chk)), 'role', 'authenticated')::text,
  true
);

do $$
declare
  n int;
  r text;
  v_admin uuid := (select admin_id from _chk);
  v_owner uuid := (select owner_id from _chk);
begin
  if v_admin is null or v_owner is null then
    raise notice 'مفيش أدمن أو صاحب معمل نشط، فحوصات الأدمن اتخطت';
    return;
  end if;

  select count(*) into n from public.doctors;
  if n <> (select doctors_count from _chk) then
    raise exception 'FAIL 10: الأدمن شايف % دكتور والمفروض %', n, (select doctors_count from _chk);
  end if;

  update public.profiles set role = 'technician' where id = v_owner;
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL 11: الأدمن غيّر دور صاحب المعمل';
  end if;

  update public.profiles set role = 'owner' where id = v_admin;
  select role into r from public.profiles where id = v_admin;
  if r <> 'admin' then
    raise exception 'FAIL 12: الأدمن رقّى نفسه لـ %', r;
  end if;

  delete from public.profiles where id = v_owner;
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL 13: الأدمن مسح صاحب المعمل';
  end if;
end $$;

-- ===== صاحب المعمل: لازم يفضل شغال =====
select set_config(
  'request.jwt.claims',
  json_build_object('sub', coalesce((select owner_id from _chk), (select tech_id from _chk)), 'role', 'authenticated')::text,
  true
);

do $$
declare
  n int;
  v_owner uuid := (select owner_id from _chk);
begin
  if v_owner is null then
    raise notice 'مفيش صاحب معمل نشط، فحص المالك اتخطى';
    return;
  end if;

  select count(*) into n from public.doctors;
  if n <> (select doctors_count from _chk) then
    raise exception 'FAIL 14: صاحب المعمل شايف % دكتور والمفروض %', n, (select doctors_count from _chk);
  end if;

  update public.profiles set active = active where id = (select tech_id from _chk);
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'FAIL 15: صاحب المعمل ميقدرش يعدّل بيانات الفني (% صف)', n;
  end if;
end $$;

select 'كل الفحوصات عدّت' as result;

rollback;
