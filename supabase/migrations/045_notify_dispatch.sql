-- 045: محرك إرسال إشعارات الطاقم (Web Push المرحلة 3). لازم 040 يكون اتطبق. خد نسخة احتياطية من الداتابيز قبل التطبيق.
-- الفحص: supabase/checks/045_notify_dispatch.sql
--
-- بيعمل إيه:
--  1) عمودين لتتبع الإرسال في lab_notifications: push_claimed_at (الصف محجوز لمحاولة جارية)، push_next_at (أقرب وقت لإعادة المحاولة).
--     مفيش صلاحية قراءة للمستخدم على العمودين دول (صلاحيات الأعمدة في 040 محددة بالاسم).
--  2) lab_notifications_claim(p_limit): بتحجز دفعة من الإشعارات المعلّقة بشكل آمن للتزامن (for update skip locked)،
--     وبتزوّد push_attempts مع الحجز. service_role بس. الصفوف اللي علقت (3 محاولات أو أقدم من يومين) بتتقفل failed.
--  3) طلبات الصفحة العامة (doctor_order) بقت بتتبعت للفنيين كمان (من غير أرقام الدكتور ولا أسعار):
--     lab_notif_kind_staff_ok بتقبل doctor_order، والإدخال من الداتابيز من غير user_id (submit_order_request) لسه بيروح للمالك.
--
-- مفيش trigger بـ pg_net: 040 ما جهّزتش pg_net ولا إعدادات التطبيق. الإرسال بيبدأ من السيرفر بعد تسجيل الإشعار (after())،
-- وأي إشعار فاضل معلّق بتبعته مسار /api/internal/notify-dispatch (يدوي أو cron المرحلة 6).

begin;

-- ===== 1) أعمدة التتبع =====
alter table public.lab_notifications add column if not exists push_claimed_at timestamptz;
alter table public.lab_notifications add column if not exists push_next_at timestamptz;

-- ===== 2) doctor_order للفنيين =====
create or replace function public.lab_notif_kind_staff_ok(p_kind text)
returns boolean
language sql
immutable
as $$
  select p_kind in ('new_order', 'doctor_order', 'due_digest', 'password_changed', 'order_assigned')
$$;

-- نفس trigger الإدخال في 040 بتعديل واحد: doctor_order من غير user_id بيروح للمالك (زي ما كان)
create or replace function public.lab_notifications_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.profiles;
begin
  if new.url is null and new.kind = 'doctor_order' then
    new.url := '/requests';
  end if;

  if new.user_id is null then
    if new.kind = 'doctor_order' or not public.lab_notif_kind_staff_ok(new.kind) then
      select p.id into new.user_id
        from public.profiles p
       where p.lab_id = new.lab_id and p.role = 'owner' and p.active and p.archived_at is null
       limit 1;
    end if;
    if new.user_id is null then
      new.push_state := 'skipped';
    end if;
    return new;
  end if;

  select * into r from public.profiles where id = new.user_id;
  if not found or r.lab_id is distinct from new.lab_id then
    raise exception 'notification_recipient_invalid';
  end if;
  if not public.lab_notif_kind_staff_ok(new.kind) and r.role <> 'owner' then
    raise exception 'notification_kind_owner_only';
  end if;
  if not r.active or r.archived_at is not null then
    new.push_state := 'skipped';
  end if;
  return new;
end;
$$;

-- ===== 3) حجز دفعة للإرسال =====
create or replace function public.lab_notifications_claim(p_limit integer default 20)
returns setof public.lab_notifications
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 100));
begin
  -- إشعار قديم (أكتر من يومين) أو علق بعد 3 محاولات: بيتقفل failed بدل ما يفضل معلّق للأبد
  update public.lab_notifications
     set push_state = 'failed',
         push_error = coalesce(push_error, 'expired'),
         push_claimed_at = null
   where push_state = 'pending'
     and (
       created_at < now() - interval '2 days'
       or (push_attempts >= 3 and (push_claimed_at is null or push_claimed_at < now() - interval '5 minutes'))
     );

  return query
  with picked as (
    select n.id
      from public.lab_notifications n
     where n.push_state = 'pending'
       and n.user_id is not null
       and n.push_attempts < 3
       and coalesce(n.push_next_at, n.created_at) <= now()
       and (n.push_claimed_at is null or n.push_claimed_at < now() - interval '5 minutes')
     order by n.created_at
     limit v_limit
     for update skip locked
  )
  update public.lab_notifications n
     set push_claimed_at = now(),
         push_attempts = n.push_attempts + 1
    from picked
   where n.id = picked.id
  returning n.*;
end;
$$;

revoke all on function public.lab_notifications_claim(integer) from public, anon, authenticated;
grant execute on function public.lab_notifications_claim(integer) to service_role;

commit;

notify pgrst, 'reload schema';
