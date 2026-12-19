import { Banner } from "@/components/ui";
import { getLabAccess } from "@/lib/plan-access";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

/** في التجربة التنبيه بيظهر بس في آخر الأيام دي */
export const TRIAL_WARN_DAYS = 3;

// تنبيه لصاحب المعمل فوق كل الصفحات:
// - في التجربة (14 يوم): ولا حاجة، المعمل يجرّب براحته من غير زرار اشتراك فوق كل صفحة.
//   في آخر 3 أيام بس: تنبيه إن الحساب هيتقفل، عشان ما يتفاجئش.
// - مشترك وفاضل أسبوع أو أقل: جدّد قبل ما الحساب يتقفل
export async function PlanBanner({ labId }: { labId: string }) {
  const access = await getLabAccess(labId);
  if (access.locked || access.expired || access.daysLeft === null) return null;

  const left = access.daysLeft === 0 ? "النهارده آخر يوم" : `فاضل ${formatCount(access.daysLeft, NOUNS.day)}`;
  let message: string;
  if (access.onTrial) {
    if (access.daysLeft > TRIAL_WARN_DAYS) return null;
    message = `التجربة المجانية قرّبت تخلص: ${left}. بعدها الحساب هيتقفل لحد ما تشترك، وبياناتك هتفضل محفوظة.`;
  } else if (access.daysLeft <= 7) {
    message = `اشتراكك قرب يخلص: ${left}. جدّد عشان الحساب ما يتقفلش.`;
  } else {
    return null;
  }

  return (
    <Banner tone="warn">
      {/* تنبيه بس، من غير زرار اشتراك. الاشتراك من «الاشتراك» في القايمة */}
      {message}
    </Banner>
  );
}
