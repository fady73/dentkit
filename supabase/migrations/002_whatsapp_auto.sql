-- الواتساب الأوتوماتيك: قالب Meta + باراميترات + سبب الفشل
alter table public.whatsapp_messages add column if not exists template_name text;
alter table public.whatsapp_messages add column if not exists template_params text[] not null default '{}';
alter table public.whatsapp_messages add column if not exists error text;

-- الإعدادات: الفني لازم يقدر يقرأ مفاتيح الإرسال (وده موجود في schema.sql)
-- الكتابة على الرسايل بتتم بـ service role من السيرفر، فمفيش سياسة جديدة مطلوبة.
