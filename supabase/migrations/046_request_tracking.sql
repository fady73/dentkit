-- 046: متابعة طلب الدكتور من صفحة المعمل (/track/r/[token]) + تحديث لحظي لطلبات الدكاترة في صفحة الطلبات.
-- لازم 044 يكون اتطبق قبله. خد backup قبل ما تشغّله. آمن لو اتشغّل أكتر من مرة.
-- الفحص: supabase/checks/046_request_tracking.sql
--
-- القواعد:
--  * كل طلب ليه track_token سري (64 حرف hex عشوائي) مش الرقم المرجعي. الدكتور بياخده مرة واحدة بعد الإرسال.
--  * الزائر مالوش أي صلاحية على الجداول. المتابعة من get_request_tracking بس (service_role، السيرفر بيبعت hash الـ IP)
--    وبترجّع حقول مختارة يدويًا: مفيش lab_id ولا id ولا موبايل ولا اسم المريض ولا أسعار ولا track_token الطلب الحقيقي.
--  * المحاولات الغلط بتتسجّل (hash بس) وبعد 30 محاولة غلط في الساعة من نفس الـ IP بنرد rate_limited.
--  * lab_request_pings: صف واحد لكل معمل بيتحدّث مع كل طلب جديد أو مراجعة. مفيهوش أي بيانات دكتور،
--    فكل أعضاء المعمل (المالك والفنيين) يستقبلوه على Realtime والصفحة تعمل refresh.

begin;

do $$
begin
  if to_regclass('public.order_requests') is null
     or to_regprocedure('public.submit_lab_page_request(text,text,text,jsonb)') is null then
    raise exception 'لازم تطبّق migration 044 (044_lab_page.sql) الأول، وبعدين 046.';
  end if;
end $$;

-- ===== 1) توكن المتابعة =====
alter table public.order_requests add column if not exists track_token text;
alter table public.order_requests
  alter column track_token set default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));
update public.order_requests set track_token = default where track_token is null;
alter table public.order_requests alter column track_token set not null;

alter table public.order_requests drop constraint if exists order_requests_track_token_format;
alter table public.order_requests add constraint order_requests_track_token_format
  check (track_token ~ '^[a-f0-9]{64}$') not valid;

create unique index if not exists order_requests_track_token_key on public.order_requests (track_token);

-- ===== 2) سجل المحاولات الغلط (hash الـ IP بس) =====
create table if not exists public.request_track_misses (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create index if not exists request_track_misses_ip_idx on public.request_track_misses (ip_hash, created_at desc);

alter table public.request_track_misses enable row level security;
revoke all on public.request_track_misses from anon, authenticated, public;

-- ===== 3) المتابعة العامة =====
create or replace function public.get_request_tracking(p_token text, p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.order_requests;
  l public.labs;
  p public.lab_public_pages;
  o public.orders;
  v_files int := 0;
  v_order jsonb;
begin
  if coalesce(length(p_ip_hash), 0) < 16 then
    raise exception 'bad_request';
  end if;

  if (select count(*) from public.request_track_misses
       where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 30 then
    return jsonb_build_object('error', 'rate_limited');
  end if;

  if p_token is not null and p_token ~ '^[a-f0-9]{64}$' then
    select * into r from public.order_requests where track_token = p_token;
  end if;
  if r.id is not null then
    select * into l from public.labs where id = r.lab_id;
  end if;

  if r.id is null or l.id is null or l.suspended_at is not null then
    insert into public.request_track_misses (ip_hash) values (p_ip_hash);
    if random() < 0.05 then
      delete from public.request_track_misses where created_at < now() - interval '1 day';
    end if;
    return null;
  end if;

  select * into p from public.lab_public_pages where lab_id = r.lab_id;
  select count(*) into v_files from public.order_request_files where request_id = r.id;

  if r.status = 'accepted' and r.order_id is not null then
    select * into o from public.orders where id = r.order_id and lab_id = r.lab_id;
    if o.id is not null then
      v_order := jsonb_build_object(
        'number', o.number,
        'status', o.status,
        'cancelled', o.cancelled_at is not null,
        'procedure', coalesce(
          (select w.name from public.work_types w where w.lab_id = o.lab_id and w.code = o.procedure_code),
          o.procedure_code),
        'teeth', to_jsonb(o.teeth),
        'shade', o.shade,
        'received_on', o.received_on,
        'due_date', o.due_date,
        'delivered_on', o.delivered_on,
        'events', coalesce((
          select jsonb_agg(jsonb_build_object('to_status', e.to_status, 'at', e.created_at) order by e.created_at)
            from public.order_events e
           where e.order_id = o.id and e.to_status is not null
        ), '[]'::jsonb)
      );
    end if;
  end if;

  return jsonb_build_object(
    'status', r.status,
    'ref', r.ref_code,
    'doctor_name', r.doctor_name,
    'services', to_jsonb(coalesce(r.services, '{}')),
    'teeth', to_jsonb(coalesce(r.teeth, '{}')),
    'shade', r.shade,
    'due_date', r.due_date,
    'notes', r.notes,
    'files_count', v_files,
    'created_at', r.created_at,
    'reviewed_at', r.reviewed_at,
    'expires_at', r.expires_at,
    'reject_reason', case when r.status = 'rejected' then r.reject_reason end,
    'lab', jsonb_build_object(
      'name', l.name,
      'theme', coalesce(p.theme, 'teal'),
      'logo_path', p.logo_path,
      'whatsapp', p.whatsapp_phone,
      'phone', p.phone,
      'slug', case when p.is_published and public.plan_allows_lab_page(l.plan, l.plan_expires_at) then p.slug end
    ),
    'order', v_order
  );
end;
$$;

revoke all on function public.get_request_tracking(text, text) from public, anon, authenticated;
grant execute on function public.get_request_tracking(text, text) to service_role;

-- ===== 4) إشارة لحظية لأعضاء المعمل (من غير أي بيانات دكتور) =====
create table if not exists public.lab_request_pings (
  lab_id uuid primary key references public.labs(id) on delete cascade,
  kind text not null default 'new' check (kind in ('new', 'reviewed')),
  changed_at timestamptz not null default now()
);

alter table public.lab_request_pings enable row level security;

drop policy if exists lab_request_pings_member_select on public.lab_request_pings;
create policy lab_request_pings_member_select on public.lab_request_pings
  for select to authenticated
  using (lab_id = public.current_lab_id());

revoke all on public.lab_request_pings from anon, authenticated, public;
grant select on public.lab_request_pings to authenticated;

create or replace function public.order_requests_ping()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.lab_request_pings (lab_id, kind, changed_at)
    values (new.lab_id, case when tg_op = 'INSERT' then 'new' else 'reviewed' end, now())
    on conflict (lab_id) do update set kind = excluded.kind, changed_at = excluded.changed_at;
  end if;
  return null;
exception when others then
  -- الإشارة تكميلية: أي مشكلة فيها ما توقفش الطلب نفسه
  return null;
end;
$$;

revoke all on function public.order_requests_ping() from public, anon, authenticated;

drop trigger if exists order_requests_ping on public.order_requests;
create trigger order_requests_ping
  after insert or update of status on public.order_requests
  for each row execute function public.order_requests_ping();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lab_request_pings'
     ) then
    alter publication supabase_realtime add table public.lab_request_pings;
  end if;
end $$;

commit;

notify pgrst, 'reload schema';
