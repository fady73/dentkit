-- رابط واحد لكل معمل: الدكتور يفتحه من غير تسجيل دخول ويبعت الحالة.
-- التوكن 64 حرف، والصفحة بتشتغل بس لو الباقة الفعلية هي المعمل المتقدّم.

alter table public.labs
  add column if not exists intake_token text;

update public.labs
set intake_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
where intake_token is null;

alter table public.labs
  alter column intake_token set default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

alter table public.labs
  alter column intake_token set not null;

create unique index if not exists labs_intake_token_key on public.labs (intake_token);

alter table public.orders
  add column if not exists source text not null default 'lab';

alter table public.orders drop constraint if exists orders_source_check;
alter table public.orders
  add constraint orders_source_check check (source in ('lab', 'doctor'));

-- بيانات الفورم بس: اسم المعمل، أسماء الدكاترة، وأسماء التركيبات. من غير أسعار أو موبايلات.
create or replace function public.get_lab_case_form(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  lab public.labs%rowtype;
  v_allowed boolean;
begin
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;

  select * into lab from public.labs where intake_token = p_token;
  if not found then
    return null;
  end if;

  v_allowed := lab.plan = 'pro'
    and (lab.plan_expires_at is null or lab.plan_expires_at >= (now() at time zone 'Africa/Cairo')::date);

  if not v_allowed then
    return jsonb_build_object('lab_name', lab.name, 'allowed', false, 'doctors', '[]'::jsonb, 'catalog', '[]'::jsonb);
  end if;

  return jsonb_build_object(
    'lab_name', lab.name,
    'allowed', true,
    'doctors', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'clinic', d.clinic) order by d.name)
      from public.doctors d
      where d.lab_id = lab.id
    ), '[]'::jsonb),
    'catalog', coalesce((
      select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name) order by c.sort, c.name)
      from public.catalog_items c
      where c.lab_id = lab.id and c.active
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_lab_case_form(text) from public;
grant execute on function public.get_lab_case_form(text) to anon, authenticated;
