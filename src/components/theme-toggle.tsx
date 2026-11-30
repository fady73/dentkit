"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { Moon, Sun } from "lucide-react";

export const THEME_KEY = "dentkit-theme";
export type ThemeName = "light" | "dark";

// الثيم بيتحفظ في المتصفح، والافتراضي فاتح
function applyTheme(theme: ThemeName) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // المتصفح ممكن يمنع التخزين، الثيم هيفضل شغال للجلسة دي
  }
}

function readTheme(): ThemeName {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

// زرار سريع في الهيدر
export function ThemeToggle() {
  const [theme, setTheme] = useState<ThemeName>("light");

  useEffect(() => {
    setTheme(readTheme());
  }, []);

  const next: ThemeName = theme === "dark" ? "light" : "dark";
  const label = next === "dark" ? "الوضع الداكن" : "الوضع الفاتح";

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        applyTheme(next);
        setTheme(next);
      }}
      className="flex size-11 items-center justify-center rounded-lg text-muted transition-colors hover:bg-page hover:text-ink"
    >
      {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
    </button>
  );
}

// اختيار الثيم في الإعدادات
export function ThemeSwitch() {
  const [theme, setTheme] = useState<ThemeName>("light");

  useEffect(() => {
    setTheme(readTheme());
  }, []);

  const options: { key: ThemeName; label: string; icon: typeof Sun }[] = [
    { key: "light", label: "فاتح", icon: Sun },
    { key: "dark", label: "داكن", icon: Moon },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:max-w-md">
      {options.map(({ key, label, icon: Icon }) => {
        const active = theme === key;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            onClick={() => {
              applyTheme(key);
              setTheme(key);
            }}
            className={clsx(
              "flex items-center justify-center gap-2 rounded-xl border px-4 py-4 text-sm font-medium transition-colors",
              active ? "border-brand bg-brand/10 text-brand" : "border-line bg-h-ffffff text-ink hover:border-brand/40",
            )}
          >
            <Icon size={18} />
            {label}
          </button>
        );
      })}
    </div>
  );
}
