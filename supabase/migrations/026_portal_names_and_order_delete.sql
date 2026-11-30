-- اسم المريض في بوابة الدكتور: أول كلمتين، عشان "عبد الله" و"أبو بكر" ما يتقطعوش.
-- وحذف الطلب للمالك بس (الواجهة بتسمح بيه لو الطلب لسه مستلم ومن غير ملفات أو دفعات).

create or replace function public.get_doctor_portal(p_token text, p_month text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  doc public.doctors%rowtype;
  v_month text;
  v_start date;
  v_end date;
begin
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;

  select * into doc from public.doctors where portal_token = p_token;
  if not found then
    return null;
  end if;

  v_month := case
    when p_month ~ '^\d{4}-(0[1-9]|1[0-2])$' then p_month
    else to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM')
  end;
  v_start := (v_month || '-01')::date;
  v_end := (v_start + interval '1 month')::date;

  return jsonb_build_object(
    'month', v_month,
    'lab_name', (select l.name from public.labs l where l.id = doc.lab_id),
    'lab_phone', (select l.phone from public.labs l where l.id = doc.lab_id),
    'doctor', jsonb_build_object('name', doc.name, 'clinic', doc.clinic, 'number', doc.number),
    'month_orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'number', o.number,
        'patient', array_to_string((regexp_split_to_array(trim(regexp_replace(coalesce(o.patient_name, ''), '\s+', ' ', 'g')), ' '))[1:2], ' '),
        'procedure', coalesce(c.name, o.procedure_code),
        'teeth', o.teeth,
        'shade', o.shade,
        'delivered_on', o.delivered_on,
        'price', o.price
      ) order by o.delivered_on, o.number)
      from public.orders o
      left join public.catalog_items c on c.lab_id = o.lab_id and c.code = o.procedure_code
      where o.doctor_id = doc.id and o.status = 'delivered' and o.cancelled_at is null
        and o.delivered_on >= v_start and o.delivered_on < v_end
    ), '[]'::jsonb),
    'month_payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'amount', p.amount, 'paid_on', p.paid_on, 'method', p.method
      ) order by p.paid_on, p.created_at)
      from public.payments p
      where p.doctor_id = doc.id and p.paid_on >= v_start and p.paid_on < v_end
    ), '[]'::jsonb),
    'open_orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'number', o.number,
        'patient', array_to_string((regexp_split_to_array(trim(regexp_replace(coalesce(o.patient_name, ''), '\s+', ' ', 'g')), ' '))[1:2], ' '),
        'procedure', coalesce(c.name, o.procedure_code),
        'teeth', o.teeth,
        'status', o.status,
        'due_date', o.due_date,
        'track_token', o.track_token
      ) order by o.due_date, o.number)
      from public.orders o
      left join public.catalog_items c on c.lab_id = o.lab_id and c.code = o.procedure_code
      where o.doctor_id = doc.id and o.status <> 'delivered' and o.cancelled_at is null
    ), '[]'::jsonb),
    'all_orders', coalesce((
      select jsonb_agg(jsonb_build_object('price', o.price, 'delivered_on', o.delivered_on))
      from public.orders o
      where o.doctor_id = doc.id and o.status = 'delivered' and o.cancelled_at is null
        and o.delivered_on is not null
    ), '[]'::jsonb),
    'all_payments', coalesce((
      select jsonb_agg(jsonb_build_object('amount', p.amount, 'paid_on', p.paid_on))
      from public.payments p
      where p.doctor_id = doc.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_doctor_portal(text, text) from public;
grant execute on function public.get_doctor_portal(text, text) to anon, authenticated;

drop policy if exists orders_delete on public.orders;
create policy orders_delete on public.orders for delete to authenticated
  using (lab_id = public.current_lab_id() and public.is_owner());
