-- 042: تصحيح أعمدة lab_public_pages.
-- المشكلة: الداتابيز كان فيها نسخة قديمة من الجدول (accepts_requests / about / whatsapp)، فـ migration 036
-- بتاع `create table if not exists` ما غيّرش حاجة، والكود والدوال بتتعامل مع (accept_requests / description / whatsapp_phone).
-- الأمان: بيحافظ على أي بيانات موجودة (بينقل about و whatsapp لو صالحين). آمن لو اتشغل أكتر من مرة.
-- لازم 036 و037 يكونوا اتطبقوا قبله.

begin;

-- 1) accepts_requests -> accept_requests
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'lab_public_pages' and column_name = 'accepts_requests'
  ) then
    if exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'lab_public_pages' and column_name = 'accept_requests'
    ) then
      execute 'update public.lab_public_pages set accept_requests = accepts_requests or accept_requests';
      execute 'alter table public.lab_public_pages drop column accepts_requests';
    else
      execute 'alter table public.lab_public_pages rename column accepts_requests to accept_requests';
    end if;
  end if;
end $$;

alter table public.lab_public_pages add column if not exists accept_requests boolean not null default false;
alter table public.lab_public_pages add column if not exists description text;
alter table public.lab_public_pages add column if not exists whatsapp_phone text;

-- 2) about -> description (بحد أقصى 300 حرف)، whatsapp -> whatsapp_phone (لو رقم موبايل مصري صالح بس)
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'lab_public_pages' and column_name = 'about'
  ) then
    execute 'update public.lab_public_pages set description = left(about, 300) where description is null and about is not null';
    execute 'alter table public.lab_public_pages drop column about';
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'lab_public_pages' and column_name = 'whatsapp'
  ) then
    execute $q$update public.lab_public_pages set whatsapp_phone = whatsapp
                where whatsapp_phone is null and whatsapp ~ '^01[0-9]{9}$'$q$;
    execute 'alter table public.lab_public_pages drop column whatsapp';
  end if;
end $$;

-- 3) القيود زي 036 (نشيل القديم الأول عشان نتفادى اختلاف الأسماء)
alter table public.lab_public_pages drop constraint if exists lab_public_pages_description_len;
alter table public.lab_public_pages
  add constraint lab_public_pages_description_len
    check (description is null or char_length(description) <= 300);

alter table public.lab_public_pages drop constraint if exists lab_public_pages_whatsapp_format;
alter table public.lab_public_pages
  add constraint lab_public_pages_whatsapp_format
    check (whatsapp_phone is null or whatsapp_phone ~ '^01[0-9]{9}$');

alter table public.lab_public_pages drop constraint if exists lab_public_pages_hours_shape;
alter table public.lab_public_pages
  add constraint lab_public_pages_hours_shape
    check (working_hours is null
           or (jsonb_typeof(working_hours) = 'array' and jsonb_array_length(working_hours) <= 7));

create unique index if not exists lab_public_pages_slug_key on public.lab_public_pages (slug);

-- 4) تأكيد إن كل الأعمدة اللي الكود محتاجها موجودة
do $$
declare
  missing text;
begin
  select string_agg(c, ', ') into missing
    from unnest(array[
      'lab_id', 'slug', 'is_published', 'accept_requests', 'show_address', 'show_hours',
      'show_work_types', 'show_whatsapp', 'description', 'working_hours', 'whatsapp_phone', 'updated_at'
    ]) as c
   where not exists (
     select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'lab_public_pages' and column_name = c
   );
  if missing is not null then
    raise exception 'lab_public_pages: أعمدة ناقصة: %', missing;
  end if;
end $$;

commit;

notify pgrst, 'reload schema';
