-- دفعات مرتبطة بطلب معين (دفع جزئي أو كامل للطلب).
-- الدفعات اللي من غير طلب (order_id = null) بتفضل زي ما هي.
-- لازم migration 007 (payments) يكون اتنفذ قبله.

alter table public.payments
  add column if not exists order_id uuid references public.orders(id) on delete set null;

create index if not exists payments_order_idx on public.payments (order_id);
