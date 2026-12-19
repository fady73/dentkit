import { Lock } from "lucide-react";
import clsx from "clsx";
import { FEATURE_LABELS, type FeatureKey, type PlanKey } from "@/lib/plans";

type Props = {
  feature: FeatureKey;
  labName: string;
  current: PlanKey;
  isOwner: boolean;
  /** inline: سطر صغير جنب الميزة. card: كارت كامل مكان الصفحة أو القسم */
  variant?: "inline" | "card";
  className?: string;
};

// باقة واحدة: أي حساب شغّال (في التجربة أو مشترك) كل ميزاته مفتوحة (hasFeature في plans.ts)، والحساب المقفول
// بيتحوّل لصفحة الاشتراك قبل ما يوصل هنا. فالكارت ده احتياطي بس، ومن غير أي زرار اشتراك أو ترقية.
export function FeatureLock({ feature, variant = "card", className }: Props) {
  if (variant === "inline") {
    return (
      <span className={clsx("inline-flex items-center gap-2 text-[13px] text-muted", className)}>
        <Lock size={14} className="shrink-0" />
        <span>مش متاحة دلوقتي</span>
      </span>
    );
  }

  return (
    <div className={clsx("rounded-2xl border border-line bg-h-ffffff px-6 py-5 shadow-sm", className)}>
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-h-f2f4f7 text-muted">
          <Lock size={18} />
        </span>
        <div>
          <h2 className="font-semibold">{FEATURE_LABELS[feature]}</h2>
          <p className="text-[13px] text-muted">الميزة دي مش متاحة على الحساب ده دلوقتي.</p>
        </div>
      </div>
    </div>
  );
}
