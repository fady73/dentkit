-- فحص 036: الصفحة العامة للمعمل.
-- شغّله بعد 036. بيتنفذ جوه transaction وبيتراجع في الآخر، فمفيش حاجة بتتغيّر.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع نتيجة "كل الفحوصات عدّت".

begin;

do $$
declare
  l uuid;
  r jsonb;
  k text;
begin
  -- 1) RLS مفعّل، وanon مالوش صلاحيات على الجدول
  if not exists (select 1 from pg_class where oid = 'public.lab_public_pages'::regclass and relrowsecurity) then
    raise exception 'FAIL 1: RLS مش مفعّل على lab_public_pages';
  end if;
  if exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'lab_public_pages' and grantee = 'anon'
  ) then
    raise exception 'FAIL 2: anon ليه صلاحيات على lab_public_pages';
  end if;

  -- 2) الدوال العامة متاحة لـ anon، وslug_available للمسجّلين بس
  if not has_function_privilege('anon', 'public.get_public_lab_page(text)', 'execute') then
    raise exception 'FAIL 3: get_public_lab_page مش متاحة لـ anon';
  end if;
  if has_function_privilege('anon', 'public.slug_available(text)', 'execute') then
    raise exception 'FAIL 4: slug_available مفتوحة لـ anon';
  end if;

  -- 3) الكلمات المحجوزة
  if not public.is_reserved_slug('admin') or not public.is_reserved_slug('l') or public.is_reserved_slug('my-lab') then
    raise exception 'FAIL 5: قايمة الكلمات المحجوزة غلط';
  end if;

  -- 4) شكل الـ slug
  select id into l from public.labs limit 1;
  if l is null then
    raise notice 'مفيش معامل، باقي الفحوصات اتخطت';
    return;
  end if;

  delete from public.lab_public_pages where lab_id = l; -- بيتراجع في الآخر

  foreach k in array array['ab', 'Abc', '-abc', 'abc-', 'a--bc', 'ab_c', 'admin', 'مصر-لاب'] loop
    begin
      insert into public.lab_public_pages (lab_id, slug) values (l, k);
      raise exception 'FAIL 6: slug "%" اتقبل', k;
    exception
      when check_violation then null;
      when others then
        if sqlerrm <> 'slug_reserved' then raise; end if;
    end;
  end loop;

  -- 5) صفحة غير منشورة ما تظهرش
  insert into public.lab_public_pages (lab_id, slug, is_published) values (l, 'check-lab-page', false);
  if public.get_public_lab_page('check-lab-page') is not null then
    raise exception 'FAIL 7: صفحة غير منشورة ظهرت';
  end if;

  -- 6) الصفحة المنشورة ما فيهاش غير الحقول المسموحة
  update public.lab_public_pages set is_published = true where lab_id = l;
  r := public.get_public_lab_page('check-lab-page');
  if r is null then
    raise exception 'FAIL 8: صفحة منشورة ما ظهرتش';
  end if;
  for k in select jsonb_object_keys(r) loop
    if k not in ('slug', 'name', 'city', 'governorate', 'description', 'address', 'hours',
                 'work_types', 'whatsapp', 'can_request', 'request_types') then
      raise exception 'FAIL 9: حقل غير مسموح في الصفحة العامة: %', k;
    end if;
  end loop;
  if r::text ilike '%portal_token%' or r::text ilike '%track_token%' or r ? 'lab_id' then
    raise exception 'FAIL 10: بيانات داخلية ظاهرة في الصفحة العامة';
  end if;

  -- 7) إخفاء الأقسام
  update public.lab_public_pages
     set show_address = false, show_work_types = false, show_whatsapp = false, show_hours = false
   where lab_id = l;
  r := public.get_public_lab_page('check-lab-page');
  if (r ->> 'address') is not null or (r -> 'work_types') <> 'null'::jsonb
     or (r ->> 'whatsapp') is not null or (r -> 'hours') <> 'null'::jsonb then
    raise exception 'FAIL 11: قسم مخفي لسه ظاهر';
  end if;

  -- 8) المعمل الموقوف ما تظهرش صفحته
  update public.labs set suspended_at = now(), suspended_reason = 'check' where id = l;
  if public.get_public_lab_page('check-lab-page') is not null then
    raise exception 'FAIL 12: معمل موقوف صفحته ظاهرة';
  end if;
  if exists (select 1 from public.list_public_lab_slugs() where slug = 'check-lab-page') then
    raise exception 'FAIL 13: معمل موقوف ظاهر في sitemap';
  end if;
end $$;

select 'كل الفحوصات عدّت' as result;

rollback;
