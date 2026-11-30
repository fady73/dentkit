-- 050: إعدادات طرق الدفع.
-- 1) "اسم صاحب الحساب" اختياري لكل طريقة (إنستاباي، فودافون كاش، تحويل بنكي) بيظهر للدكتور جنب الرقم.
--    العمود account_name موجود من 029؛ هنا بنضمنه بس (لو قاعدة اتعملت من غير 029).
-- 2) "تعليمات للدكتور" بقت خانة عامة واحدة للمعمل (labs.payment_instructions) فوق كل الطرق،
--    بدل ما كانت مكتوبة في خانة "أخرى". "أخرى" بقت خانتها اسم الطريقة بس (زي method_label في الإيصال).
-- 3) التعليمات القديمة اللي كانت في "أخرى" بتتنقل للخانة العامة، وخانة "أخرى" بتاخد اسم افتراضي.
-- آمن إنه يتشغل أكتر من مرة.

alter table public.lab_payment_methods add column if not exists account_name text;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.lab_payment_methods'::regclass and conname = 'lab_payment_methods_account_name_len') then
    alter table public.lab_payment_methods
      add constraint lab_payment_methods_account_name_len check (account_name is null or char_length(account_name) <= 60);
  end if;
end $$;

alter table public.labs add column if not exists payment_instructions text;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.labs'::regclass and conname = 'labs_payment_instructions_len') then
    alter table public.labs
      add constraint labs_payment_instructions_len check (payment_instructions is null or char_length(payment_instructions) <= 500);
  end if;
end $$;

-- نقل التعليمات القديمة من "أخرى" (لو الخانة العامة لسه فاضية)
update public.labs l
set payment_instructions = m.handle
from public.lab_payment_methods m
where m.lab_id = l.id
  and m.kind = 'other'
  and nullif(btrim(m.handle), '') is not null
  and nullif(btrim(l.payment_instructions), '') is null;

-- خانة "أخرى" بقت اسم الطريقة: اللي اتنقلت تعليماتها بتاخد اسم افتراضي المالك يغيّره
update public.lab_payment_methods m
set handle = 'طريقة تانية'
from public.labs l
where l.id = m.lab_id
  and m.kind = 'other'
  and m.handle = l.payment_instructions;
