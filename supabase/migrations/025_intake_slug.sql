-- رابط إرسال الحالات يبقى قصير: 8 حروف، واللينك الطويل القديم يفضل شغال.

alter table public.labs
  add column if not exists intake_token text;

update public.labs
set intake_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
where intake_token is null;

alter table public.labs
  alter column intake_token set default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

alter table public.orders
  add column if not exists source text not null default 'lab';

alter table public.orders drop constraint if exists orders_source_check;
alter table public.orders
  add constraint orders_source_check check (source in ('lab', 'doctor'));

create or replace function public.make_intake_slug()
returns text
language plpgsql
volatile
as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  candidate text;
  i int;
  n int;
begin
  for n in 1..12 loop
    candidate := '';
    for i in 1..8 loop
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    if not exists (select 1 from public.labs where intake_slug = candidate) then
      return candidate;
    end if;
  end loop;
  return candidate || substr(md5(random()::text), 1, 2);
end;
$$;

revoke all on function public.make_intake_slug() from public;

alter table public.labs
  add column if not exists intake_slug text;

update public.labs
set intake_slug = public.make_intake_slug()
where intake_slug is null;

alter table public.labs
  alter column intake_slug set default public.make_intake_slug();

alter table public.labs
  alter column intake_slug set not null;

create unique index if not exists labs_intake_slug_key on public.labs (intake_slug);
create unique index if not exists labs_intake_token_key on public.labs (intake_token);

-- الفورم العام: اسم المعمل والتركيبات بس. من غير أسماء الدكاترة.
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
  if p_token is null or length(p_token) < 8 then
    return null;
  end if;

  select * into lab
  from public.labs
  where intake_slug = p_token or intake_token = p_token;
  if not found then
    return null;
  end if;

  v_allowed := lab.plan = 'pro'
    and (lab.plan_expires_at is null or lab.plan_expires_at >= (now() at time zone 'Africa/Cairo')::date);

  if not v_allowed then
    return jsonb_build_object(
      'lab_name', lab.name,
      'allowed', false,
      'has_doctors', false,
      'catalog', '[]'::jsonb
    );
  end if;

  return jsonb_build_object(
    'lab_name', lab.name,
    'allowed', true,
    'has_doctors', exists (select 1 from public.doctors d where d.lab_id = lab.id),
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
