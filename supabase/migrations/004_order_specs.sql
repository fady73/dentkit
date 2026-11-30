-- مواصفات التركيبة: المادة وخط التراجع والتشطيب (اختيارية)
alter table public.orders
  add column if not exists material text,
  add column if not exists margin text,
  add column if not exists finish text;
