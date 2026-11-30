"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { inputClass } from "@/components/ui";

// بحث حي: بيحدّث ?q= بعد 300ms من آخر كتابة
export function DoctorSearch({ initial }: { initial: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [value, setValue] = useState(initial);

  useEffect(() => {
    if (value.trim() === initial.trim()) return;
    const timer = setTimeout(() => {
      const term = value.trim();
      router.replace(term ? `${pathname}?q=${encodeURIComponent(term)}` : pathname, { scroll: false });
    }, 300);
    return () => clearTimeout(timer);
  }, [value, initial, pathname, router]);

  return (
    <div className="relative flex w-full sm:w-auto">
      <Search size={18} className="pointer-events-none absolute inset-y-0 start-3 my-auto text-muted" />
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="بحث باسم الدكتور أو العيادة"
        className={`${inputClass} w-full ps-9 sm:w-64`}
      />
    </div>
  );
}
