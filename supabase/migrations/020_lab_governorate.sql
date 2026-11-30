-- المحافظة والمدينة بقوا خانتين منفصلتين.
-- labs.city بيفضل المدينة، و labs.governorate هي المحافظة.

alter table public.labs add column if not exists governorate text;

-- المعمل الجديد بياخد المحافظة من الـ metadata بتاعة التسجيل
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  new_lab uuid;
begin
  if new.raw_user_meta_data ? 'lab_name' then
    insert into public.labs (name, governorate, city, phone)
    values (
      new.raw_user_meta_data->>'lab_name',
      nullif(new.raw_user_meta_data->>'governorate', ''),
      coalesce(nullif(new.raw_user_meta_data->>'city', ''), 'أسيوط'),
      new.raw_user_meta_data->>'phone'
    )
    returning id into new_lab;

    insert into public.profiles (id, lab_id, full_name, email, role)
    values (
      new.id,
      new_lab,
      coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), new.email),
      new.email,
      'owner'
    );
  end if;
  return new;
end
$$;
