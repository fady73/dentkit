import { CreditCard } from "lucide-react";
import { Banner, buttonClass } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { getLabAccess, ordersThisCycle } from "@/lib/plan-access";
import { getLimit, nextPlanWithMoreOf, ordersLimitState, planName } from "@/lib/plans";
import { renewLink, upgradeLink } from "@/lib/plan-upgrade";
import { UpgradeLink } from "@/components/upgrade-link";

// تنبيه في الصفحة الرئيسية: الاشتراك انتهى، أو الطلبات وصلت 80% من حد الباقة (تنبيه هادي)،
// أو وصلت الحد فعلًا (رسالة واضحة + زرار ترقية). الشغل مش بيتوقف قبل الحد الفعلي.
export async function PlanBanner({
  labId,
  labName,
  isOwner,
}: {
  labId: string;
  labName: string;
  isOwner: boolean;
}) {
  const access = await getLabAccess(labId);
  const max = getLimit(access, "orders_per_month");

  const supabase = await createClient();
  const used = max === null && !access.expired ? 0 : (await ordersThisCycle(supabase)).used;
  const state = ordersLimitState(used, max);

  let tone: "warn" | "danger" | null = null;
  let message = "";
  let href: string | null = null;

  if (access.expired) {
    tone = "danger";
    message = `اشتراكك انتهى والمعمل رجع لباقة «${planName(access.plan)}». الميزات الإضافية مقفولة لحد ما تجدد.`;
    href = renewLink({ labName, current: access.plan });
  } else if (state === "full") {
    tone = "danger";
    const next = nextPlanWithMoreOf(access, "orders_per_month");
    message = `وصلت الحد: ${used} من ${max} طلب في الـ30 يوم دي، ومش هتقدر تضيف طلب جديد لحد ما الفترة تتجدد أو ترقّي باقتك.`;
    if (next) href = upgradeLink({ labName, current: access.plan, target: next });
  } else if (state === "warn") {
    tone = "warn";
    const next = nextPlanWithMoreOf(access, "orders_per_month");
    message = `قربت من حد الباقة: ${used} من ${max} طلب في الـ30 يوم دي. تقدر تكمّل شغلك عادي.`;
    if (next) href = upgradeLink({ labName, current: access.plan, target: next });
  }

  if (!tone) return null;

  return (
    <Banner tone={tone}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{message}</span>
        {isOwner && href ? (
          <UpgradeLink href={href} className={buttonClass("primary", "sm")}>
            <CreditCard size={16} />
            {access.expired ? "جدّد الاشتراك" : "رقّي الآن"}
          </UpgradeLink>
        ) : !isOwner ? (
          <span className="text-[13px]">كلّم صاحب المعمل عشان يرقّي الباقة.</span>
        ) : null}
      </div>
    </Banner>
  );
}
