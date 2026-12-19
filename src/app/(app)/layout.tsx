import { Suspense } from "react";
import Link from "next/link";
import { AlarmClock, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { NotificationBell } from "@/components/notification-bell";
import { countUnread, loadHiddenKinds } from "@/lib/notifications-data";
import { CommandPalette } from "@/components/command-palette";
import { requireSession } from "@/lib/session";
import { ordersBadgeCount } from "@/lib/doctor-requests-url";
import { getLabAccess } from "@/lib/plan-access";
import { hasFeature } from "@/lib/plans";
import { getLabPageLive, getLayoutCounts, getPendingRequests, getPendingTransfers } from "@/lib/layout-counts";
import { DOCTOR_REQUESTS_HREF } from "@/lib/doctor-requests-url";
import { TransfersRealtime } from "@/components/transfers-realtime";
import { RequestsRealtime } from "@/components/requests-realtime";
import { currentPlatformAdmin } from "@/lib/platform-admin";
import { SidebarNav } from "@/components/sidebar-nav";
import { BrandMark } from "@/components/brand";
import { CardTables } from "@/components/card-tables";
import { MobileDrawer } from "@/components/mobile-drawer";
import { ThemeToggle } from "@/components/theme-toggle";
import { StaffPushOptIn } from "@/components/staff-push-opt-in";
import { PushTokenField } from "@/components/push-token-field";
import { OnboardingTour } from "@/components/onboarding-tour";
import { PlanBanner } from "@/components/plan-banner";
import type { Role } from "@/lib/domain/status";
import { NOUNS, formatCount } from "@/lib/domain/arabic";
import { signOut } from "../(auth)/actions";

// العدادات بتتحمل بعد ما الهيكل يظهر، فالصفحة متستناش 3 استعلامات قبل أول رسم
async function SidebarWithBadges({ role, hidden, labId }: { role: Role; hidden: string[]; labId: string }) {
  // رابط الأدمن بيظهر لأدمن المنصة بس (جدول platform_admins)
  // طلبات صفحة المعمل اللي ما نزلتش أوردر لوحدها بتتعد على خانة "الطلبات" (لو الباقة بتفتح الصفحة العامة بس)
  const [counts, platformAdmin, pendingTransfers, labPage] = await Promise.all([
    getLayoutCounts(),
    role === "owner" ? currentPlatformAdmin() : Promise.resolve(null),
    role === "owner" ? getPendingTransfers() : Promise.resolve(0),
    getLabAccess(labId).then(async (access) => {
      if (!hasFeature(access, "lab_public_page")) return { pending: 0, live: false };
      const [pending, live] = await Promise.all([getPendingRequests(labId, role), getLabPageLive(labId, role)]);
      return { pending, live };
    }),
  ]);
  const isAdmin = Boolean(platformAdmin);
  // لو خانة "طلبات الصفحة" ظاهرة، عدّاد الطلبات المعلّقة بيبقى عليها، و"الطلبات" بتعد المستلم بس
  return (
    <SidebarNav
      role={role}
      badges={{
        "/orders": labPage.live ? counts.received : ordersBadgeCount(counts.received, labPage.pending),
        [DOCTOR_REQUESTS_HREF]: labPage.pending,
        "/payments/transfers": pendingTransfers,
      }}
      hidden={hidden}
      isAdmin={isAdmin}
      labPageLive={labPage.live}
    />
  );
}

async function HeaderStatus() {
  const { open, late } = await getLayoutCounts();
  return (
    <>
      <span className="hidden items-center gap-1.5 rounded-full bg-h-e6f4f3 px-3 py-1 text-[13px] font-medium text-brand md:inline-flex">
        <span className="size-2 rounded-full bg-brand" />
        {formatCount(open, NOUNS.order)} مفتوح
      </span>
      <Link
        href="/orders?status=late"
        aria-label={late ? `${formatCount(late, NOUNS.order)} متأخر` : "طلبات متأخرة"}
        title={late ? `${formatCount(late, NOUNS.order)} متأخر` : "مفيش طلبات متأخرة"}
        className="relative flex size-11 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-ink"
      >
        <AlarmClock size={20} />
        {late ? <span className="absolute end-1.5 top-1.5 size-2 rounded-full bg-danger" /> : null}
      </Link>
    </>
  );
}

// جرس الإشعارات: العدّاد من الداتابيز عند فتح الصفحة، وبعدها بيتحدّث لحظيًا من المتصفح
async function HeaderBell({ userId }: { userId: string }) {
  const supabase = await createClient();
  const hidden = await loadHiddenKinds(supabase, userId);
  const unread = await countUnread(supabase, userId, hidden);
  return <NotificationBell userId={userId} initialCount={unread} hidden={hidden} />;
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // الهيكل بيترسم حتى لو الحساب مقفول (صفحة الاشتراك جواه)، وكل صفحة بتقفل نفسها
  const ctx = await requireSession({ allowLocked: true });
  const initial = (ctx.fullName ?? "").trim().charAt(0) || "؟";
  // المصروفات والأرباح بتفضل في المنيو، والصفحة نفسها بتظهر قفل وزرار ترقية لو الباقة مش بتفتحها
  const hidden: string[] = [];

  // نفس محتوى السايدبار على الديسكتوب (ثابت) وعلى الموبايل (درج)
  const sidebarContent = (
    <>
      <div className="mb-8 px-6">
        <BrandMark light />
      </div>
      <Suspense fallback={<SidebarNav role={ctx.role} hidden={hidden} isAdmin={false} />}>
        <SidebarWithBadges role={ctx.role} hidden={hidden} labId={ctx.lab.id} />
      </Suspense>
      <div className="mt-auto border-t border-white/10 px-5 pt-4">
        <p className="truncate text-[15px] font-medium text-white">{ctx.lab.name}</p>
        <p className="mt-0.5 truncate text-[13px] text-[#c9d6d5]">
          {ctx.fullName} · {ctx.role === "owner" ? "صاحب المعمل" : "فني"}
        </p>
        <form action={signOut} className="mt-3">
          <PushTokenField />
          <button className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-white/25 text-sm font-medium text-white transition-colors hover:bg-white/10">
            <LogOut size={16} className="rtl-flip" />
            تسجيل الخروج
          </button>
        </form>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-brand-dark py-6 lg:flex">
        {sidebarContent}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-16 items-center gap-2 border-b border-line bg-h-ffffff px-3 sm:gap-3 md:gap-4 md:px-6 lg:px-8">
          <MobileDrawer>{sidebarContent}</MobileDrawer>
          <div className="min-w-0 flex-1 md:max-w-md">
            <CommandPalette />
          </div>
          <div className="ms-auto flex shrink-0 items-center gap-1 sm:gap-2 md:gap-3">
            <Suspense fallback={null}>
              <HeaderStatus />
            </Suspense>
            <Suspense fallback={null}>
              <HeaderBell userId={ctx.userId} />
            </Suspense>
            <ThemeToggle />
            <span className="flex size-8 items-center justify-center rounded-full bg-h-e6f4f3 text-[13px] font-semibold text-brand">
              {initial}
            </span>
          </div>
        </header>
        <main className="min-w-0 flex-1 p-4 md:p-6 lg:p-8">
          <StaffPushOptIn presentation="banner" />
          {ctx.role === "owner" ? (
            <Suspense fallback={null}>
              <PlanBanner labId={ctx.lab.id} />
            </Suspense>
          ) : null}
          {children}
        </main>
        {/* إشعار لحظي بالتحويلات الجديدة: للمالك بس (الفني الـ RLS بتمنعه) */}
        {ctx.role === "owner" ? <TransfersRealtime labId={ctx.lab.id} /> : null}
        {/* أوردرات صفحة المعمل بتظهر لحظيًا بتوست: لكل أعضاء المعمل (اسم الدكتور بس، من غير موبايل) */}
        <RequestsRealtime labId={ctx.lab.id} />
        <CardTables />
        {/* الجولة الإرشادية: بتبدأ لوحدها لصاحب معمل جديد، أو بـ ?tour=1 من صفحة "إزاي أبدأ" */}
        <Suspense fallback={null}>
          <OnboardingTour />
        </Suspense>
      </div>
    </div>
  );
}
