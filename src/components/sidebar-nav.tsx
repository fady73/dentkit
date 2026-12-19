"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Banknote,
  BellRing,
  BookOpen,
  ClipboardList,
  CreditCard,
  Globe,
  KeyRound,
  LayoutDashboard,
  PackageCheck,
  LifeBuoy,
  PlusCircle,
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

const GROUPS = [
  {
    label: "التشغيل",
    items: [
      { href: "/today", label: "نظرة عامة", icon: LayoutDashboard, ownerOnly: false, techHidden: true },
      { href: "/orders", label: "الطلبات", icon: ClipboardList, ownerOnly: false },
      { href: "/orders/new", label: "طلب جديد", icon: PlusCircle, ownerOnly: false },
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
      { href: "/settings?tab=team", label: "الفريق", icon: Users, ownerOnly: true, strictOwner: true },
      { href: "/settings", label: "الإعدادات", icon: Settings, ownerOnly: true, strictOwner: true },
      { href: "/subscription", label: "الاشتراك", icon: CreditCard, ownerOnly: true, strictOwner: true },
      { href: "/support", label: "الدعم الفني", icon: LifeBuoy, ownerOnly: true, strictOwner: true },
    ],
  },
  {
    label: "حسابي",
    items: [
      { href: "/notifications", label: "الإشعارات", icon: BellRing, ownerOnly: false },
      { href: "/profile", label: "حسابي وكلمة المرور", icon: KeyRound, ownerOnly: false },
      { href: "/help", label: "إزاي أبدأ", icon: BookOpen, ownerOnly: false },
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
}: {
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

  return (
    <nav className="flex flex-col gap-5 px-3">
      {groups.map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <p className="px-3 pb-1 text-[11px] font-medium text-white/45">{group.label}</p>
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
                  "flex h-11 items-center gap-3 rounded-lg border-s-[3px] px-3 text-[15px] transition-colors",
                  active
                    ? "border-accent bg-brand-active font-medium text-white"
                    : "border-transparent text-[#c9d6d5] hover:bg-brand-active/50 hover:text-white",
                )}
              >
                <Icon size={20} strokeWidth={1.6} />
                {label}
                {badge > 0 ? (
                  <span
                    title={badgeText.title}
                    className="ms-auto rounded-full bg-accent px-2 py-0.5 text-[12px] font-medium text-brand-dark"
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
