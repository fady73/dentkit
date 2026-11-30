-- حالة الإشعارات على جهاز الدكتور. الصفحة بتبلغ الحالة لما الدكتور يفتحها،
-- وصاحب المعمل بيشوفها في صفحة الدكتور.
-- لازم migration 007 (portal_token) و008 و009 يكونوا اتنفذوا قبله.

alter table public.doctors
  add column if not exists push_status text not null default 'unknown'
    check (push_status in ('unknown', 'enabled', 'off', 'denied', 'unsupported'));

alter table public.doctors
  add column if not exists push_status_at timestamptz;

-- بيشتغل بتوكن الحساب (portal_token) أو توكن الطلب (track_token)، والاتنين بيوصلوا للدكتور
create or replace function public.report_push_status(p_token text, p_status text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doctor uuid;
begin
  if length(coalesce(p_token, '')) < 32 then return false; end if;
  if p_status not in ('enabled', 'off', 'denied', 'unsupported') then return false; end if;

  select id into v_doctor from public.doctors where portal_token = p_token;
  if v_doctor is null then
    select o.doctor_id into v_doctor from public.orders o where o.track_token = p_token;
  end if;
  if v_doctor is null then return false; end if;

  update public.doctors
    set push_status = p_status, push_status_at = now()
    where id = v_doctor;

  return true;
end;
$$;

revoke all on function public.report_push_status(text, text) from public;
grant execute on function public.report_push_status(text, text) to anon, authenticated;
