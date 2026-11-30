-- 040: Web Push لطاقم المعمل (المالك والفني) عن طريق FCM + توسيع إشعارات المعمل.
-- لازم 033 → 039 يكونوا اتطبقوا قبله. الفحص: supabase/checks/040_lab_push.sql
--
-- بيعمل إيه:
--  1) lab_push_tokens: توكنات أجهزة الطاقم. المستخدم يشوف جهازه هو بس (من غير عمود token نفسه)،
--     ومفيش insert/update من الـ API: التسجيل من السيرفر عن طريق lab_push_register (service_role بس).
--  2) توسيع lab_notifications (اللي اتعملت في 037): user_id، url داخلي، dedupe_key، حالة الإرسال،
--     أنواع جديدة، ومستلم واحد لكل صف. كل مستخدم يشوف إشعاراته هو بس، والأنواع الخاصة بالمالك
--     مقفولة على المالك (trigger عند الإدخال + policy عند القراءة).
--  3) notification_prefs: تفضيلات كل مستخدم لكل نوع إشعار.
--  4) notification_settings: إعدادات التنبيه اليومي بمواعيد التسليم.
--  5) تنضيف: توكنات قديمة وإشعارات أقدم من 90 يوم (service_role بس).
--
-- أنواع الإشعارات (kind):
--   للمالك بس : doctor_order (طلب من صفحة المعمل العامة)، order_unconfirmed، tech_status، payment_transfer،
--               dues_overdue، plan_limit، subscription_expiring، lab_suspended
--   للطاقم     : new_order (طلب دكتور عبر الرابط)، due_digest، password_changed، order_assigned
--
-- ملحوظة: 'doctor_order' فضل بمعناه في 037 (طلب من الصفحة العامة، رابطه /requests) عشان فحص 037 وصفحة الطلبات
-- متتأثرش، والطلبات اللي بتيجي عبر /d/[token] ليها نوع جديد 'new_order'.

begin;

-- ===== 1) توكنات أجهزة الطاقم =====
create table if not exists public.lab_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lab_id uuid not null references public.labs(id) on delete cascade,
  token text not null unique check (char_length(token) between 20 and 4096),
  platform text not null default 'web' check (platform in ('web', 'android', 'ios')),
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists lab_push_tokens_user_idx on public.lab_push_tokens (user_id, last_seen_at desc);
create index if not exists lab_push_tokens_lab_idx on public.lab_push_tokens (lab_id);
create index if not exists lab_push_tokens_seen_idx on public.lab_push_tokens (last_seen_at);

alter table public.lab_push_tokens enable row level security;

drop policy if exists lab_push_tokens_own_select on public.lab_push_tokens;
create policy lab_push_tokens_own_select on public.lab_push_tokens
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists lab_push_tokens_own_delete on public.lab_push_tokens;
create policy lab_push_tokens_own_delete on public.lab_push_tokens
  for delete to authenticated
  using (user_id = auth.uid());

-- من غير عمود token: التوكن سر الجهاز، والـ API مش محتاج يرجّعه
revoke all on public.lab_push_tokens from anon, authenticated, public;
grant select (id, user_id, lab_id, platform, user_agent, created_at, last_seen_at) on public.lab_push_tokens to authenticated;
grant delete on public.lab_push_tokens to authenticated;

-- التسجيل: السيرفر بس. lab_id بييجي من البروفايل مش من العميل.
--  * نفس التوكن لنفس المستخدم خلال 10 دقايق: مفيش كتابة.
--  * توكن جديد: حد أقصى 10 توكنات جديدة في الساعة، و10 أجهزة للمستخدم (الأقدم بيتمسح).
--  * توكن موجود لمستخدم تاني (نفس الجهاز اتسجّل عليه حد تاني): بينتقل للمستخدم الحالي.
create or replace function public.lab_push_register(
  p_user uuid,
  p_token text,
  p_platform text,
  p_user_agent text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  prof public.profiles;
  ex public.lab_push_tokens;
  existed boolean;
  n int;
begin
  if p_token is null or char_length(p_token) not between 20 and 4096 then
    raise exception 'bad_token';
  end if;
  if p_platform is null or p_platform not in ('web', 'android', 'ios') then
    raise exception 'bad_platform';
  end if;

  select * into prof from public.profiles
   where id = p_user and lab_id is not null and active and archived_at is null;
  if not found then
    raise exception 'user_inactive';
  end if;

  perform pg_advisory_xact_lock(hashtext('lab_push_register:' || p_user::text));

  select * into ex from public.lab_push_tokens where token = p_token;
  existed := found;
  if existed and ex.user_id = p_user and ex.lab_id = prof.lab_id and ex.last_seen_at > now() - interval '10 minutes' then
    return jsonb_build_object('status', 'unchanged');
  end if;

  if not existed then
    select count(*) into n from public.lab_push_tokens
     where user_id = p_user and created_at > now() - interval '1 hour';
    if n >= 10 then
      raise exception 'rate_limited';
    end if;
  end if;

  insert into public.lab_push_tokens (user_id, lab_id, token, platform, user_agent)
  values (p_user, prof.lab_id, p_token, p_platform, left(p_user_agent, 300))
  on conflict (token) do update
    set user_id = excluded.user_id,
        lab_id = excluded.lab_id,
        platform = excluded.platform,
        user_agent = excluded.user_agent,
        last_seen_at = now();

  delete from public.lab_push_tokens
   where user_id = p_user
     and id not in (
       select id from public.lab_push_tokens
        where user_id = p_user
        order by last_seen_at desc, created_at desc
        limit 10
     );

  return jsonb_build_object('status', case when existed then 'updated' else 'created' end);
end;
$$;

revoke all on function public.lab_push_register(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.lab_push_register(uuid, text, text, text) to service_role;

-- مسح توكن الجهاز ده (عند تسجيل الخروج). بيمسح توكن المستخدم نفسه بس.
create or replace function public.lab_push_unregister(p_user uuid, p_token text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.lab_push_tokens where user_id = p_user and token = p_token;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.lab_push_unregister(uuid, text) from public, anon, authenticated;
grant execute on function public.lab_push_unregister(uuid, text) to service_role;

-- أي مستخدم يتوقّف أو يتأرشف أو ينتقل لمعمل تاني: توكناته تتمسح فورًا
create or replace function public.profiles_drop_push_tokens()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.lab_push_tokens where user_id = new.id;
  return new;
end;
$$;

drop trigger if exists profiles_drop_push_tokens on public.profiles;
create trigger profiles_drop_push_tokens
  after update of active, archived_at, lab_id on public.profiles
  for each row
  when (
    (old.active and not new.active)
    or (old.archived_at is null and new.archived_at is not null)
    or old.lab_id is distinct from new.lab_id
  )
  execute function public.profiles_drop_push_tokens();

-- ===== 2) توسيع lab_notifications =====
alter table public.lab_notifications add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.lab_notifications add column if not exists url text;
alter table public.lab_notifications add column if not exists dedupe_key text;
-- الصفوف القديمة (037) اتعرضت في التطبيق بس: 'skipped'. الجديدة بتبدأ 'pending'.
alter table public.lab_notifications add column if not exists push_state text not null default 'skipped';
alter table public.lab_notifications alter column push_state set default 'pending';
alter table public.lab_notifications add column if not exists pushed_at timestamptz;
alter table public.lab_notifications add column if not exists push_attempts int not null default 0;
alter table public.lab_notifications add column if not exists push_error text;

alter table public.lab_notifications drop constraint if exists lab_notifications_kind_check;
alter table public.lab_notifications add constraint lab_notifications_kind_check check (kind in (
  'doctor_order', 'new_order', 'order_unconfirmed', 'tech_status', 'payment_transfer', 'dues_overdue',
  'due_digest', 'password_changed', 'plan_limit', 'subscription_expiring', 'lab_suspended', 'order_assigned'
));

alter table public.lab_notifications drop constraint if exists lab_notifications_url_check;
alter table public.lab_notifications add constraint lab_notifications_url_check check (
  url is null or (url ~ '^/[^/\\]' and char_length(url) <= 300)
);

alter table public.lab_notifications drop constraint if exists lab_notifications_push_state_check;
alter table public.lab_notifications add constraint lab_notifications_push_state_check
  check (push_state in ('pending', 'sent', 'failed', 'skipped'));

alter table public.lab_notifications drop constraint if exists lab_notifications_dedupe_len_check;
alter table public.lab_notifications add constraint lab_notifications_dedupe_len_check
  check (dedupe_key is null or char_length(dedupe_key) <= 200);

-- الصفوف القديمة (قبل 040) كانت لمالك المعمل
update public.lab_notifications n
   set user_id = (
         select p.id from public.profiles p
          where p.lab_id = n.lab_id and p.role = 'owner' and p.active and p.archived_at is null
          limit 1
       ),
       url = coalesce(n.url, '/requests')
 where n.user_id is null and n.kind = 'doctor_order';

-- منع تكرار نفس الإشعار لنفس المستخدم (on conflict (user_id, dedupe_key) do nothing)
create unique index if not exists lab_notifications_dedupe_uidx
  on public.lab_notifications (user_id, dedupe_key);

create index if not exists lab_notifications_user_idx
  on public.lab_notifications (user_id, read_at, created_at desc);
create index if not exists lab_notifications_pending_idx
  on public.lab_notifications (created_at) where push_state = 'pending';

-- الأنواع المسموحة للفني (أي نوع تاني للمالك بس)
create or replace function public.lab_notif_kind_staff_ok(p_kind text)
returns boolean
language sql
immutable
as $$
  select p_kind in ('new_order', 'due_digest', 'password_changed', 'order_assigned')
$$;

-- عند الإدخال:
--  * بدون user_id (إدخال من الداتابيز زي submit_order_request): الأنواع الخاصة بالمالك بتروح لمالك المعمل.
--  * مع user_id: لازم يكون من نفس المعمل، والنوع الخاص بالمالك مايتبعتش لفني.
--  * مستلم موقوف أو مؤرشف: الصف بيتسجّل بس مفيش push.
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
    if not public.lab_notif_kind_staff_ok(new.kind) then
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

drop trigger if exists lab_notifications_before_insert on public.lab_notifications;
create trigger lab_notifications_before_insert
  before insert on public.lab_notifications
  for each row execute function public.lab_notifications_before_insert();

-- القراءة والتعديل: إشعاراتي أنا بس، وفي معملي الحالي. الأنواع الخاصة بالمالك مقفولة لو مبقاش مالك.
drop policy if exists lab_notifications_owner_select on public.lab_notifications;
drop policy if exists lab_notifications_owner_update on public.lab_notifications;
drop policy if exists lab_notifications_own_select on public.lab_notifications;
drop policy if exists lab_notifications_own_update on public.lab_notifications;

create policy lab_notifications_own_select on public.lab_notifications
  for select to authenticated
  using (
    user_id = auth.uid()
    and lab_id = public.current_lab_id()
    and (public.is_owner() or public.lab_notif_kind_staff_ok(kind))
  );

create policy lab_notifications_own_update on public.lab_notifications
  for update to authenticated
  using (
    user_id = auth.uid()
    and lab_id = public.current_lab_id()
    and (public.is_owner() or public.lab_notif_kind_staff_ok(kind))
  )
  with check (user_id = auth.uid() and lab_id = public.current_lab_id());

-- المستخدم يقرا أعمدة العرض بس (حالة الإرسال وأخطاء FCM داخلية) ويعدّل read_at بس
revoke all on public.lab_notifications from anon, authenticated, public;
grant select (id, lab_id, user_id, kind, title, body, ref_id, url, read_at, created_at)
  on public.lab_notifications to authenticated;
grant update (read_at) on public.lab_notifications to authenticated;

-- الجرس بيتحدّث لحظيًا (الـ RLS بتتطبق على realtime)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lab_notifications'
     ) then
    alter publication supabase_realtime add table public.lab_notifications;
  end if;
end $$;

-- ===== 3) تفضيلات الإشعارات لكل مستخدم =====
create table if not exists public.notification_prefs (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in (
    'doctor_order', 'new_order', 'order_unconfirmed', 'tech_status', 'payment_transfer', 'dues_overdue',
    'due_digest', 'password_changed', 'plan_limit', 'subscription_expiring', 'lab_suspended', 'order_assigned'
  )),
  push boolean not null default true,
  in_app boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);

alter table public.notification_prefs enable row level security;

drop policy if exists notification_prefs_own on public.notification_prefs;
create policy notification_prefs_own on public.notification_prefs
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.current_lab_id() is not null);

revoke all on public.notification_prefs from anon, authenticated, public;
grant select, insert, update, delete on public.notification_prefs to authenticated;

-- ===== 4) إعدادات التنبيه اليومي بمواعيد التسليم (توقيت القاهرة) =====
alter table public.notification_settings add column if not exists due_alert_enabled boolean not null default true;
alter table public.notification_settings add column if not exists due_alert_hour int not null default 9;
alter table public.notification_settings add column if not exists due_alert_days int[] not null default '{0,1}';

alter table public.notification_settings drop constraint if exists notification_settings_due_alert_hour_check;
alter table public.notification_settings add constraint notification_settings_due_alert_hour_check
  check (due_alert_hour between 5 and 22);
alter table public.notification_settings drop constraint if exists notification_settings_due_alert_days_check;
alter table public.notification_settings add constraint notification_settings_due_alert_days_check
  check (due_alert_days <@ array[0, 1, 2, 3] and cardinality(due_alert_days) <= 4);

-- ===== 5) تنضيف (من الـ cron بـ service_role) =====
-- الإشعارات بتتحفظ 90 يوم عشان مفاتيح dedupe (زي plan_80 لنفس دورة الاشتراك) متتكررش بدري.
create or replace function public.lab_push_cleanup()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t int;
  n int;
begin
  delete from public.lab_push_tokens where last_seen_at < now() - interval '60 days';
  get diagnostics t = row_count;
  delete from public.lab_notifications where created_at < now() - interval '90 days';
  get diagnostics n = row_count;
  return jsonb_build_object('tokens', t, 'notifications', n);
end;
$$;

revoke all on function public.lab_push_cleanup() from public, anon, authenticated;
grant execute on function public.lab_push_cleanup() to service_role;

commit;

notify pgrst, 'reload schema';
