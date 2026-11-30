-- اختياري: تشغيل تذكيرات الإشعارات كل 15 دقيقة (Vercel Hobby بيسمح بكرون يومي بس).
-- بيشتغل بـ pg_cron + pg_net جوه Supabase، وبيستدعي /api/cron/lab-notifications بالسر بتاعك.
-- مش جزء من الـ migrations: شغّله يدويًا في SQL Editor بعد ما تغيّر القيمتين تحت.
--   1) APP_URL: دومين التطبيق (https://dentkit.app)
--   2) SECRET: نفس قيمة NOTIFY_DISPATCH_SECRET في Vercel
-- ملاحظة: السر هيتخزّن جوه تعريف الـ job في cron.job (للأدمن بس). متحطّوش في ملف في git.
--
-- لإلغاء التشغيل:
--   select cron.unschedule('lab-notify-frequent');
--   select cron.unschedule('lab-notify-daily');

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- كل 15 دقيقة: تأكيد الطلبات + ملخص التسليم (بيتبعت مرة في اليوم بالـ dedupe) + إعادة إرسال أي push فشل
select cron.schedule(
  'lab-notify-frequent',
  '*/15 * * * *',
  $job$
  select net.http_post(
    url := 'APP_URL/api/cron/lab-notifications?tasks=frequent',
    headers := jsonb_build_object('x-notify-secret', 'SECRET', 'content-type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $job$
);

-- مرة في اليوم الساعة 07:00 UTC: نهاية الاشتراك + المستحقات المتأخرة + تنظيف القديم
select cron.schedule(
  'lab-notify-daily',
  '0 7 * * *',
  $job$
  select net.http_post(
    url := 'APP_URL/api/cron/lab-notifications?tasks=daily',
    headers := jsonb_build_object('x-notify-secret', 'SECRET', 'content-type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $job$
);
