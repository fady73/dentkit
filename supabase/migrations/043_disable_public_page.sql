-- 043: إلغاء الصفحة العامة للمعمل (/l/[slug]) وطلبات الدكاترة منها.
-- التطبيق مابقاش بيستخدمهم. مفيش حذف بيانات: الجداول (lab_public_pages / order_requests ...) بتفضل زي ما هي.
-- اللي بيعمله: يقفل أي وصول عام (anon) للدوال، ويلغي نشر أي صفحة. آمن لو اتشغل أكتر من مرة،
-- وآمن حتى لو 036 / 037 / 042 ما اتطبقوش (بيتخطى أي حاجة مش موجودة).

begin;

do $$
begin
  if to_regprocedure('public.get_public_lab_page(text)') is not null then
    revoke execute on function public.get_public_lab_page(text) from public, anon, authenticated;
  end if;
  if to_regprocedure('public.list_public_lab_slugs()') is not null then
    revoke execute on function public.list_public_lab_slugs() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.slug_available(text)') is not null then
    revoke execute on function public.slug_available(text) from public, anon, authenticated;
  end if;
  if to_regclass('public.lab_public_pages') is not null then
    execute 'update public.lab_public_pages set is_published = false where is_published';
  end if;
end $$;

commit;

notify pgrst, 'reload schema';
