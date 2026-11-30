import Link from "next/link";
import clsx from "clsx";
import { FileText, Users } from "lucide-react";

const TABS = [
  { key: "receivables", href: "/receivables", label: "المستحقات على الدكاترة", icon: Users },
  { key: "monthly", href: "/accounts", label: "فواتير الشهر", icon: FileText },
] as const;

// شريط موحّد لقسمي الحسابات (المستحقات وفواتير الشهر). المصروفات والأرباح ليها خانة لوحدها.
export function FinanceTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <div className="no-print mb-6 inline-flex max-w-full gap-1 overflow-x-auto rounded-lg bg-h-e9edff p-1">
      {TABS.map(({ key, href, label, icon: Icon }) => (
        <Link
          key={key}
          href={href}
          className={clsx(
            "flex items-center gap-1.5 whitespace-nowrap rounded px-4 py-1.5 text-sm font-medium transition-all",
            active === key ? "bg-brand text-white shadow-sm" : "text-h-3e4948 hover:bg-h-ffffff hover:text-ink",
          )}
        >
          <Icon size={16} />
          {label}
        </Link>
      ))}
    </div>
  );
}
