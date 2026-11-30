-- فحص 050: إعدادات طرق الدفع.
-- شغّله في SQL Editor بعد 050. بيعمل معمل تجريبي جوه transaction وبيتراجع في الآخر، فمفيش حاجة بتتغيّر.
-- لو أي فحص فشل هتظهر رسالة FAIL، ولو عدّى كله هتطلع "OK: كل فحوص 050 عدّت".

begin;

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'labs' and column_name = 'payment_instructions') then
    raise exception 'FAIL 1: عمود labs.payment_instructions ناقص';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'lab_payment_methods' and column_name = 'account_name') then
    raise exception 'FAIL 2: عمود lab_payment_methods.account_name ناقص';
  end if;
  -- مفيش "أخرى" لسه شايلة تعليمات طويلة اتنقلت (النقل اشتغل)
  if exists (select 1 from public.lab_payment_methods m join public.labs l on l.id = m.lab_id
              where m.kind = 'other' and m.handle = l.payment_instructions) then
    raise exception 'FAIL 3: فيه معمل خانة "أخرى" عنده لسه هي نفس التعليمات (النقل ما كملش)';
  end if;
end $$;

do $$
declare
  v_lab uuid := gen_random_uuid();
begin
  insert into public.labs (id, name, plan) values (v_lab, 'معمل فحص 050', 'enterprise');

  -- التعليمات العامة لحد 500 حرف
  update public.labs set payment_instructions = 'حوّل وابعت صورة الإيصال من صفحة حسابك' where id = v_lab;
  begin
    update public.labs set payment_instructions = repeat('x', 501) where id = v_lab;
    raise exception 'FAIL 4: اتقبلت تعليمات أطول من 500 حرف';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;

  -- اسم صاحب الحساب لكل طريقة، اختياري ولحد 60 حرف
  insert into public.lab_payment_methods (lab_id, kind, handle, account_name, is_active)
  values (v_lab, 'instapay', 'lab@instapay', 'محمد أحمد', true),
         (v_lab, 'vodafone_cash', '01012345678', null, true);
  begin
    insert into public.lab_payment_methods (lab_id, kind, handle, account_name, is_active)
    values (v_lab, 'bank_transfer', 'EG000000', repeat('x', 61), true);
    raise exception 'FAIL 5: اتقبل اسم صاحب حساب أطول من 60 حرف';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;

  raise notice 'OK: كل فحوص 050 عدّت';
end $$;

rollback;
