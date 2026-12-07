import { Check, Crown, Lock, ShieldCheck, Sparkles } from "lucide-react";
import clsx from "clsx";
import { buttonClass } from "@/components/ui";
import { UpgradeLink } from "@/components/upgrade-link";
import {
  ACTIVE_FEATURES,
  FEATURE_LABELS,
  featuresOf,
  minPlanFor,
  planName,
  purchasablePlan,
  type FeatureKey,
  type PlanKey,
} from "@/lib/plans";
import { checkoutPlanOf, upgradeLinkForFeature } from "@/lib/plan-upgrade";

type Props = {
  feature: FeatureKey;
  labName: string;
  current: PlanKey;
  /** صاحب المعمل بس هو اللي يرقّي. الفني بيشوف "كلّم صاحب المعمل" */
  isOwner: boolean;
  /** inline: سطر صغير جنب الميزة. card: كارت كامل مكان الصفحة أو القسم */
  variant?: "inline" | "card";
  className?: string;
};

/** وصف قصير لكل ميزة بتتقفل في صفحة كاملة */
const FEATURE_PITCH: Partial<Record<FeatureKey, string>> = {
  expenses: "سجّل مصروفات المعمل واعرف صافي ربحك الحقيقي كل شهر، من غير شيتات ولا حسابات يدوي.",
  recurring_expenses: "الإيجار والمرتبات بتتسجل لوحدها كل شهر، فمتنساش مصروف.",
  payment_collection: "الدكتور يدفع من لينكه بإنستاباي أو فودافون كاش ويرفع الإيصال، وانت تأكد بضغطة.",
  payment_reminders: "تذكير تلقائي للدكتور بالمستحقات المتأخرة عليه.",
  doctor_intake: "الدكتور يبعت الطلب من لينكه، وينزل عندك أوردر جاهز.",
  lab_public_page: "صفحة عامة لمعملك تستقبل منها طلبات دكاترة جداد.",
  technician_roles: "ضيف فنيين يشتغلوا على الطلبات من غير ما يشوفوا الفلوس.",
};

/** أهم اللي الباقة بتفتحه، والميزة المقفولة الأول */
function unlocks(feature: FeatureKey, plan: PlanKey, max = 6): string[] {
  const all = featuresOf(plan);
  const keys = [feature, ...ACTIVE_FEATURES.filter((key) => key !== feature && all.has(key))];
  return keys.slice(0, max).map((key) => FEATURE_LABELS[key]);
}

// الميزة المقفولة بتظهر بقفل و"متاحة في باقة ..." وزرار "رقّي الآن" بيودّي للدفع، مش بتختفي.
export function FeatureLock({ feature, labName, current, isOwner, variant = "card", className }: Props) {
  const targetKey = purchasablePlan(minPlanFor(feature));
  const target = planName(targetKey);
  const href = upgradeLinkForFeature({ labName, current, feature });
  const online = checkoutPlanOf(href) !== null;

  if (variant === "inline") {
    return (
      <span className={clsx("inline-flex flex-wrap items-center gap-2 text-[13px] text-muted", className)}>
        <Lock size={14} className="shrink-0" />
        <span>متاحة في باقة {target}</span>
        {isOwner ? (
          <UpgradeLink href={href} className="font-medium text-brand underline">
            رقّي الآن
          </UpgradeLink>
        ) : null}
      </span>
    );
  }

  return (
    <div className={clsx("overflow-hidden rounded-2xl border border-line bg-h-ffffff shadow-sm", className)}>
      <div className="relative bg-gradient-to-l from-h-e9edff via-h-f8f9fc to-h-ffffff px-6 pb-6 pt-7">
        <span className="absolute left-5 top-5 inline-flex items-center gap-1 rounded-full bg-h-ffffff/80 px-2.5 py-1 text-[12px] font-medium text-brand ring-1 ring-brand/15">
          <Crown size={13} />
          باقة {target}
        </span>
        <span className="flex size-12 items-center justify-center rounded-xl bg-brand text-white shadow-sm">
          <Lock size={22} />
        </span>
        <h2 className="mt-4 text-xl font-semibold">{FEATURE_LABELS[feature]}</h2>
        <p className="mt-1.5 max-w-md text-[13px] leading-6 text-muted">
          {FEATURE_PITCH[feature] ?? `الميزة دي متاحة في باقة ${target}.`}
        </p>
      </div>

      <div className="border-t border-line px-6 py-5">
        <p className="mb-3 flex items-center gap-1.5 text-[13px] font-semibold">
          <Sparkles size={15} className="text-brand" />
          اللي هتفتحه مع باقة {target}
        </p>
        <ul className="grid grid-cols-1 gap-2 text-[13px] sm:grid-cols-2">
          {unlocks(feature, targetKey).map((text, index) => (
            <li key={text} className="flex items-start gap-2">
              <span
                className={clsx(
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full",
                  index === 0 ? "bg-brand text-white" : "bg-h-e9edff text-brand",
                )}
              >
                <Check size={11} strokeWidth={3} />
              </span>
              <span className={index === 0 ? "font-medium" : undefined}>{text}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-3 border-t border-line bg-h-f8f9fc px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
        {isOwner ? (
          <>
            {online ? (
              <div>
                <p className="flex items-baseline gap-1">
                  <span className="text-2xl font-bold tracking-tight">800</span>
                  <span className="text-sm font-semibold">جنيه</span>
                  <span className="text-[12px] text-muted">/ شهريًا</span>
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-[12px] text-muted">
                  <ShieldCheck size={13} />
                  دفع آمن، والتفعيل فوري بعد الدفع
                </p>
              </div>
            ) : (
              <p className="text-[13px] text-muted">كلّمنا ونفعّلهالك.</p>
            )}
            <UpgradeLink href={href} className={clsx(buttonClass("primary"), "h-11 w-full px-6 sm:w-auto")}>
              <Crown size={18} />
              رقّي الآن
            </UpgradeLink>
          </>
        ) : (
          <p className="text-[13px] text-muted">كلّم صاحب المعمل عشان يرقّي الباقة.</p>
        )}
      </div>
    </div>
  );
}
