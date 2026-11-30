-- المعمل بيبعت رسالة حرة للدكتور من صفحة الدكتور. لازم السجل يقبل النوع ده.
-- لازم migration 011 يكون اتنفذ قبله.

alter table public.push_log drop constraint if exists push_log_kind_check;
alter table public.push_log
  add constraint push_log_kind_check check (kind in ('order_status', 'payment_reminder', 'manual'));
