"use client";

import { useState } from "react";
import { CityInput } from "@/components/city-input";
import { Field } from "@/components/ui";
import { ALL_CITIES, EGYPT_GOVERNORATES, GOVERNORATE_CITIES } from "@/lib/egypt-cities";

// المحافظة والمدينة مع بعض: اختيار المحافظة بيفلتر المدن اللي بعدها
export function GeoFields({
  governorateDefault,
  cityDefault,
  governorateLabel = "المحافظة",
  cityLabel = "المدينة",
}: {
  governorateDefault?: string | null;
  cityDefault?: string | null;
  governorateLabel?: string;
  cityLabel?: string;
}) {
  const [governorate, setGovernorate] = useState(governorateDefault ?? "");
  const cityOptions = GOVERNORATE_CITIES[governorate] ?? ALL_CITIES;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={governorateLabel}>
        <CityInput
          name="governorate"
          defaultValue={governorateDefault ?? ""}
          options={EGYPT_GOVERNORATES}
          placeholder="اختار المحافظة"
          onChange={setGovernorate}
        />
      </Field>
      <Field label={cityLabel}>
        {/* key بيتغيّر مع المحافظة عشان المدينة تتصفّر لو المحافظة اتغيرت */}
        <CityInput
          key={governorate}
          name="city"
          defaultValue={governorate === (governorateDefault ?? "") ? (cityDefault ?? "") : ""}
          options={cityOptions}
          placeholder={governorate ? "اختار المدينة" : "اختار المحافظة الأول"}
        />
      </Field>
    </div>
  );
}
