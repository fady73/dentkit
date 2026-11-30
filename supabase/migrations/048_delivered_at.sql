-- 048: وقت التسليم الفعلي (delivered_at).
-- لما الطلب يبقى "اتسلم" بنسجّل الوقت الفعلي، والجداول بتعرض "اتسلم يوم X" بدل الميعاد المتوقع.
-- delivered_on (التاريخ بس) موجود من 028 وبيتملى في orders_guard، وده بيكمّله بالوقت بالظبط ومن غير ما نلمس orders_guard.
-- آمن إنه يتشغل أكتر من مرة.

alter table public.orders add column if not exists delivered_at timestamptz;

-- trigger منفصل: أي انتقال لـ delivered بيسجل الوقت، والرجوع منه بيمسحه.
-- بيشتغل على الـ insert كمان (طلب اتسجل متسلم على طول).
create or replace function public.orders_delivered_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'delivered' then
      new.delivered_at := coalesce(new.delivered_at, now());
      new.delivered_on := coalesce(new.delivered_on, (new.delivered_at at time zone 'Africa/Cairo')::date);
    else
      new.delivered_at := null;
    end if;
  elsif new.status is distinct from old.status then
    if new.status = 'delivered' then
      new.delivered_at := now();
      new.delivered_on := coalesce(new.delivered_on, (now() at time zone 'Africa/Cairo')::date);
    else
      new.delivered_at := null;
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists orders_delivered_at_trg on public.orders;
create trigger orders_delivered_at_trg
  before insert or update of status on public.orders
  for each row execute function public.orders_delivered_at();

-- الطلبات القديمة: الوقت من آخر مرة دخلت حالة "اتسلم" في سجل الحالات، ولو مفيش سجل نرجع لـ delivered_on ثم updated_at.
-- بنعطّل الـ triggers العادية بس (user) عشان التحديث ده ما يعدّيش على orders_guard أو أي إشعار.
alter table public.orders disable trigger user;

update public.orders o
set delivered_at = coalesce(
      (select max(e.created_at) from public.order_events e
        where e.order_id = o.id and e.to_status = 'delivered'),
      case when o.delivered_on is not null
           then (o.delivered_on::timestamp + interval '12 hours') at time zone 'Africa/Cairo' end,
      o.updated_at,
      o.created_at
    )
where o.status = 'delivered' and o.delivered_at is null;

update public.orders
set delivered_on = (delivered_at at time zone 'Africa/Cairo')::date
where status = 'delivered' and delivered_on is null and delivered_at is not null;

alter table public.orders enable trigger user;

-- صفحة تتبع الطلب للدكتور (046) بترجع delivered_on بالفعل، فمفيش تغيير مطلوب هناك.
