"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, Plus, Wallet } from "lucide-react";
import clsx from "clsx";

// تاب "طلب جديد" بيظهر بس لو باقة المعمل بتفتح doctor_intake
export function DoctorTabBar({ token, intake }: { token: string; intake: boolean }) {
  const pathname = usePathname();
  const base = `/d/${token}`;
  const tabs = [
    { href: `${base}/orders`, label: "طلباتي", icon: ClipboardList, match: `${base}/orders` },
    ...(intake ? [{ href: `${base}/new`, label: "طلب جديد", icon: Plus, match: `${base}/new` }] : []),
    { href: `${base}/account`, label: "حسابي", icon: Wallet, match: `${base}/account` },
  ];

  return (
    <nav className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-h-ffffff/95 backdrop-blur md:inset-x-auto md:left-1/2 md:bottom-5 md:w-max md:-translate-x-1/2 md:rounded-2xl md:border md:shadow-xl md:shadow-ink/10">
      <ul className={clsx("mx-auto grid max-w-lg md:min-w-96", intake ? "grid-cols-3" : "grid-cols-2")}>
        {tabs.map((tab) => {
          const active = pathname === tab.match || pathname.startsWith(`${tab.match}/`);
          const Icon = tab.icon;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                className={clsx(
                  "m-1 flex h-14 flex-col items-center justify-center gap-1 rounded-xl text-[12px] font-medium transition",
                  active ? "bg-h-eef6f5 text-brand" : "text-muted hover:bg-page hover:text-ink",
                )}
              >
                <Icon size={20} />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
