-- 049: أسماء أنواع الشغل الافتراضية بالعربي (وتد وقلب، واقي ليلي) بدل الإنجليزي.
-- بيغيّر الاسم بس لو المعمل لسه سايبه زي ما هو (ما عدّلوش بإيده)، والمعامل الجديدة بتاخد الأسماء العربي.
-- المصطلحات المعروفة زي Inlay/Onlay بتفضل زي ما هي. آمن إنه يتشغل أكتر من مرة.

update public.work_types set name = 'وتد وقلب' where code = 'post_core' and name = 'Post & Core';
update public.work_types set name = 'واقي ليلي' where code = 'night_guard' and name = 'Night Guard';

-- نفس دالة 028 بالظبط، والفرق الاسمين بس
create or replace function public.seed_new_lab()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  with seeded as (
    insert into public.work_types (lab_id, code, name, unit_type, include_pontics, sort_order)
    values
      (new.id, 'crown_zirconia', 'زركونيا', 'per_tooth', false, 1),
      (new.id, 'emax', 'إيماكس', 'per_tooth', false, 2),
      (new.id, 'pfm', 'بورسلين على معدن', 'per_tooth', false, 3),
      (new.id, 'full_metal', 'معدن كامل', 'per_tooth', false, 4),
      (new.id, 'temp_crown', 'مؤقت', 'per_tooth', false, 5),
      (new.id, 'veneer', 'فينير', 'per_tooth', false, 6),
      (new.id, 'inlay', 'Inlay/Onlay', 'per_tooth', false, 7),
      (new.id, 'post_core', 'وتد وقلب', 'per_tooth', false, 8),
      (new.id, 'bridge', 'كوبري', 'per_tooth', true, 9),
      (new.id, 'implant', 'زرعة', 'per_tooth', false, 10),
      (new.id, 'full_denture', 'طقم كامل', 'per_jaw', false, 11),
      (new.id, 'partial_denture', 'طقم جزئي', 'per_jaw', false, 12),
      (new.id, 'flexible_denture', 'طقم مرن', 'per_jaw', false, 13),
      (new.id, 'night_guard', 'واقي ليلي', 'per_jaw', false, 14),
      (new.id, 'ortho_appliance', 'جهاز تقويم', 'per_jaw', false, 15),
      (new.id, 'other', 'أخرى', 'per_case', false, 100)
    returning id, code
  )
  insert into public.work_type_pricing (work_type_id, lab_id, default_price)
  select s.id, new.id,
    case s.code
      when 'crown_zirconia' then 1800
      when 'temp_crown' then 450
      when 'inlay' then 600
      when 'veneer' then 1500
      when 'bridge' then 1600
      when 'implant' then 2800
      when 'partial_denture' then 3200
      when 'full_denture' then 4500
      when 'ortho_appliance' then 2500
      else 0
    end
  from seeded s;

  insert into public.whatsapp_settings (lab_id) values (new.id);
  return new;
end
$$;
