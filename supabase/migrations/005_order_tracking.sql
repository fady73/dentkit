-- رابط تتبع عام للطلب: الدكتور يفتحه من غير تسجيل دخول
-- التوكن 64 حرف عشوائي (من uuid v4 مرتين) فمش ممكن يتخمّن.
alter table public.orders
  add column if not exists track_token text not null
  default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

create unique index if not exists orders_track_token_key on public.orders (track_token);

-- بترجّع بيانات التتبع فقط (من غير السعر أو اسم المريض أو الملاحظات أو الملفات)
create or replace function public.get_order_tracking(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'lab_name', l.name,
    'lab_phone', l.phone,
    'doctor_name', d.name,
    'number', o.number,
    'status', o.status,
    'cancelled', o.cancelled_at is not null,
    'kind', o.kind,
    'procedure', coalesce(c.name, o.procedure_code),
    'teeth', o.teeth,
    'shade', o.shade,
    'received_on', o.received_on,
    'due_date', o.due_date,
    'delivered_on', o.delivered_on,
    'events', coalesce((
      select jsonb_agg(
        jsonb_build_object('to_status', e.to_status, 'at', e.created_at)
        order by e.created_at
      )
      from public.order_events e
      where e.order_id = o.id and e.to_status is not null
    ), '[]'::jsonb)
  )
  from public.orders o
  join public.labs l on l.id = o.lab_id
  join public.doctors d on d.id = o.doctor_id
  left join public.catalog_items c on c.lab_id = o.lab_id and c.code = o.procedure_code
  where length(p_token) >= 32 and o.track_token = p_token;
$$;

revoke all on function public.get_order_tracking(text) from public;
grant execute on function public.get_order_tracking(text) to anon, authenticated;
