-- المرحلة 1 (4): تذكير المستحقات على واتساب مع سجل بآخر مرة اتبعت فيها.
-- بنستخدم whatsapp_messages: النوع الجديد payment_reminder، وعمود channel بيفرّق بين
-- الإرسال التلقائي (cloud_api) والفتح اليدوي لواتساب (manual).

begin;

-- القيد بيتمسح بالاسم وعلى عمود kind بس (زي migration 022)
do $$
declare
  r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid
     and att.attnum = any (con.conkey)
    where con.conrelid = 'public.whatsapp_messages'::regclass
      and con.contype = 'c'
      and att.attname = 'kind'
  loop
    execute format('alter table public.whatsapp_messages drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.whatsapp_messages drop constraint if exists whatsapp_messages_kind_check;
alter table public.whatsapp_messages
  add constraint whatsapp_messages_kind_check
  check (kind in ('order_received', 'order_ready', 'month_balance', 'custom', 'payment_reminder'));

alter table public.whatsapp_messages
  add column if not exists channel text not null default 'cloud_api';

alter table public.whatsapp_messages drop constraint if exists whatsapp_messages_channel_check;
alter table public.whatsapp_messages
  add constraint whatsapp_messages_channel_check check (channel in ('cloud_api', 'manual'));

create index if not exists whatsapp_messages_reminder_idx
  on public.whatsapp_messages (lab_id, doctor_id, created_at desc)
  where kind = 'payment_reminder';

commit;

notify pgrst, 'reload schema';
