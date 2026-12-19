"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Banknote,
  ClipboardList,
  CreditCard,
  Globe,
  LayoutDashboard,
  LifeBuoy,
  Plus,
  Settings,
  ShieldCheck,
  Stethoscope,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import clsx from "clsx";
import type { Role } from "@/lib/domain/status";
import { DOCTOR_REQUESTS_HREF } from "@/lib/doctor-requests-url";

// القايمة: صفحات بس، و"طلب جديد" زرار فوق. الإشعارات في الجرس فوق، و"حسابي" و"إزاي أبدأ" تحت جنب اسمك.
const GROUPS = [
  {
    label: "التشغيل",
    items: [
      { href: "/today", label: "نظرة عامة", icon: LayoutDashboard, ownerOnly: false, techHidden: true },
      { href: "/orders", label: "الطلبات", icon: ClipboardList, ownerOnly: false },
      { href: "/doctors", label: "الدكاترة", icon: Stethoscope, ownerOnly: false },
    ],
  },
  {
    label: "الحسابات",
    items: [
      { href: "/receivables", label: "الحسابات", icon: Wallet, ownerOnly: true },
      // إيصالات التحويل من الدكاترة: للمالك بس (الفني مبيشوفهاش في المنيو، والـ RLS والصفحة بيمنعوه كمان)
      { href: "/payments/transfers", label: "التحويلات", icon: Banknote, ownerOnly: true, strictOwner: true },
      { href: "/reports", label: "المصروفات والأرباح", icon: TrendingUp, ownerOnly: true },
    ],
  },
  {
    label: "الإدارة",
    items: [
      // مين عليه إيه من الطلبات. إدارة الحسابات نفسها تبويب جوه الإعدادات
      { href: "/team", label: "شغل الفريق", icon: Users, ownerOnly: true, strictOwner: true },
      { href: "/settings", label: "الإعدادات والفريق", icon: Settings, ownerOnly: true, strictOwner: true },
      { href: "/subscription", label: "الاشتراك", icon: CreditCard, ownerOnly: true, strictOwner: true },
      { href: "/support", label: "الدعم الفني", icon: LifeBuoy, ownerOnly: true, strictOwner: true },
    ],
  },
] as const;

// قسم الحسابات بتابين: المستحقات والفواتير. المصروفات والأرباح خانة لوحدها.
const FINANCE_PATHS = ["/receivables", "/accounts"];

function isActive(pathname: string, href: string, status: string | null) {
  if (href === "/receivables") return FINANCE_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  if (href === DOCTOR_REQUESTS_HREF) return pathname === "/orders" && status === "requests";
  if (href === "/orders") {
    if (pathname === "/orders") return status !== "requests";
    return pathname.startsWith("/orders/") && pathname !== "/orders/new";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

// نص العلامة وعنوانها لكل خانة. الافتراضي "جديد": على "الطلبات" = طلبات مستلمة لسه متبدأتش + طلبات من صفحة المعمل محتاجة مراجعة.
const BADGE_TEXT: Record<string, { title: string; text: (count: number) => string }> = {
  "/payments/transfers": { title: "تحويلات في انتظار التأكيد", text: (count) => `${count} معلّق` },
  [DOCTOR_REQUESTS_HREF]: { title: "طلبات من صفحة المعمل محتاجة مراجعة", text: (count) => `${count} معلّق` },
};

// بيظهر تحت "الطلبات" بس لو صفحة المعمل منشورة واستقبال الطلبات شغال
const LAB_PAGE_ITEM = { href: DOCTOR_REQUESTS_HREF, label: "طلبات الصفحة", icon: Globe, ownerOnly: false } as const;
const DEFAULT_BADGE = {
  title: "طلبات جديدة: مستلمة لسه متبدأتش أو طلبات من صفحة المعمل محتاجة مراجعة",
  text: (count: number) => `${count} جديد`,
};

const ADMIN_ITEM = { href: "/admin", label: "الأدمن", icon: ShieldCheck, ownerOnly: true } as const;

export function SidebarNav({
  role,
  badges = {},
  hidden = [],
  isAdmin = false,
  labPageLive = false,
  canCreateOrders = true,
}: {
  /** الفني ممكن مايبقاش ليه صلاحية تسجيل طلبات */
  canCreateOrders?: boolean;
  role: Role;
  /** صفحة المعمل منشورة وبتستقبل طلبات: خانة "طلبات الصفحة" بتظهر */
  labPageLive?: boolean;
  badges?: Partial<Record<string, number>>;
  /** صفحات مخفية من المنيو (مثلاً المصروفات في الباقة المجانية) */
  hidden?: readonly string[];
  isAdmin?: boolean;
}) {
  const pathname = usePathname();
  const status = useSearchParams().get("status");
  const groups = GROUPS.map((group) => ({
    label: group.label,
    items: [
      ...(group.label === "التشغيل" && labPageLive
        ? [group.items[0], group.items[1], LAB_PAGE_ITEM, ...group.items.slice(2)]
        : group.items),
      ...(group.label === "الإدارة" && isAdmin ? [ADMIN_ITEM] : []),
    ].filter((item) => {
      if (hidden.includes(item.href)) return false;
      if ("strictOwner" in item && item.strictOwner && role !== "owner") return false;
      if ("techHidden" in item && item.techHidden && role === "technician") return false;
      return role !== "technician" || !item.ownerOnly;
    }),
  })).filter((group) => group.items.length > 0);

  const newOrderActive = pathname === "/orders/new";

  return (
    <nav className="flex flex-col gap-4 px-3">
      {canCreateOrders ? (
        <Link
          href="/orders/new"
          data-tour="nav:/orders/new"
          aria-current={newOrderActive ? "page" : undefined}
          className={clsx(
            "flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors",
            newOrderActive ? "bg-white text-brand-dark" : "bg-accent text-brand-dark hover:bg-white",
          )}
        >
          <Plus size={18} strokeWidth={2.2} />
          طلب جديد
        </Link>
      ) : null}
      {groups.map((group) => (
        <div key={group.label} className="flex flex-col gap-0.5">
          <p className="px-3 pb-1 text-[11px] font-medium tracking-wide text-white/40">{group.label}</p>
          {group.items.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href, status);
            const badge = badges[href] ?? 0;
            const badgeText = BADGE_TEXT[href] ?? DEFAULT_BADGE;
            return (
              <Link
                key={href}
                href={href}
                data-tour={`nav:${href}`}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "flex h-9 items-center gap-2.5 rounded-md px-3 text-[14px] transition-colors",
                  active ? "bg-white/12 font-medium text-white" : "text-white/70 hover:bg-white/6 hover:text-white",
                )}
              >
                <Icon size={18} strokeWidth={1.7} className={active ? "text-accent" : undefined} />
                <span className="truncate">{label}</span>
                {badge > 0 ? (
                  <span
                    title={badgeText.title}
                    className="ms-auto rounded-full bg-accent px-1.5 py-px text-[11px] font-semibold text-brand-dark"
                  >
                    {badgeText.text(badge)}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
