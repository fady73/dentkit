-- لينك الدكتور الموحّد: تأكيد طلب الدكتور، سبب الرفض، أرقام الدفع، وصور الدكتور.

alter table public.orders add column if not exists confirmed_at timestamptz;
alter table public.orders add column if not exists cancel_reason text;

alter table public.orders add column if not exists source text;
update public.orders set source = 'lab' where source is null;
alter table public.orders alter column source set default 'lab';
alter table public.orders drop constraint if exists orders_source_check;
alter table public.orders add constraint orders_source_check check (source in ('lab', 'doctor'));

alter table public.labs add column if not exists instapay text;
alter table public.labs add column if not exists vodafone_cash text;

-- طلب المعمل بيتأكد لوحده. طلب الدكتور يستنى لحد ما المعمل يأكده.
create or replace function public.orders_mark_confirmed()
returns trigger
language plpgsql
as $$
begin
  if new.confirmed_at is null and coalesce(new.source, 'lab') is distinct from 'doctor' then
    new.confirmed_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists orders_mark_confirmed on public.orders;
create trigger orders_mark_confirmed
  before insert on public.orders
  for each row execute function public.orders_mark_confirmed();

-- الطلبات القديمة متعتبرش مستنية تأكيد
update public.orders
set confirmed_at = coalesce(created_at, now())
where confirmed_at is null;

insert into storage.buckets (id, name, public)
values ('doctor-photos', 'doctor-photos', false)
on conflict (id) do nothing;

drop policy if exists doctor_photos_select on storage.objects;
create policy doctor_photos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'doctor-photos'
    and (storage.foldername(name))[1] = public.current_lab_id()::text
  );
