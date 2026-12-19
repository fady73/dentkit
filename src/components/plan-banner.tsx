import Link from "next/link";
import { CreditCard } from "lucide-react";
import { Banner, buttonClass } from "@/components/ui";
import { getLabAccess } from "@/lib/plan-access";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

// تنبيه لصاحب المعمل فوق كل الصفحات:
// - في التجربة (14 يوم): فاضل كام يوم، وبعدها الحساب هيتقفل
// - مشترك وفاضل أسبوع أو أقل: جدّد قبل ما الحساب يتقفل
export async function PlanBanner({ labId }: { labId: string }) {
  const access = await getLabAccess(labId);
  if (access.locked || access.expired || access.daysLeft === null) return null;

  const left = access.daysLeft === 0 ? "النهارده آخر يوم" : `فاضل ${formatCount(access.daysLeft, NOUNS.day)}`;
  let tone: "ok" | "warn";
  let message: string;
  if (access.onTrial) {
    tone = access.daysLeft <= 3 ? "warn" : "ok";
    message = `أنت في فترة التجربة المجانية: ${left}. بعدها الحساب هيتقفل لحد ما تشترك، وبياناتك هتفضل محفوظة.`;
  } else if (access.daysLeft <= 7) {
    tone = "warn";
    message = `اشتراكك قرب يخلص: ${left}. جدّد عشان الحساب ما يتقفلش.`;
  } else {
    return null;
  }

  return (
    <Banner tone={tone}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{message}</span>
        <Link href="/subscription" className={buttonClass("primary", "sm")}>
          <CreditCard size={16} />
          {access.onTrial ? "اشترك الآن" : "جدّد الاشتراك"}
        </Link>
      </div>
    </Banner>
  );
}
