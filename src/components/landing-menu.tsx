"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";

const LINKS = [
  ["#how", "إزاي بيشتغل"],
  ["#features", "المميزات"],
  ["#pricing", "الباقات"],
  ["#faq", "أسئلة شائعة"],
] as const;

export function LandingMenu() {
  const [open, setOpen] = useState(false);

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-label={open ? "إغلاق القائمة" : "القائمة"}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="rounded-lg p-2 text-ink hover:bg-h-f2f4f7"
      >
        {open ? <X size={22} /> : <Menu size={22} />}
      </button>
      {open ? (
        <nav className="absolute inset-x-0 top-16 border-b border-line bg-h-ffffff px-5 py-2 shadow-lg">
          {LINKS.map(([href, label]) => (
            <a
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className="block rounded-lg px-3 py-3 text-sm font-medium text-ink hover:bg-h-f2f4f7"
            >
              {label}
            </a>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
