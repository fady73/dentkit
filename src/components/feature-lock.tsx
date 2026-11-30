import { Lock, MessageCircle } from "lucide-react";
import clsx from "clsx";
import { buttonClass } from "@/components/ui";
import { FEATURE_LABELS, minPlanFor, planName, type FeatureKey, type PlanKey } from "@/lib/plans";
import { upgradeLinkForFeature } from "@/lib/plan-upgrade";

type Props = {
  feature: FeatureKey;
  labName: string;
  current: PlanKey;
  /** صاحب المعمل بس هو اللي يطلب الترقية. الفني بيشوف "كلّم صاحب المعمل" */
  isOwner: boolean;
  /** inline: سطر صغير جنب الميزة. card: كارت كامل مكان الصفحة أو القسم */
  variant?: "inline" | "card";
  className?: string;
};

// الميزة المقفولة بتظهر بقفل صغير و"متاحة في باقة ..." وزرار "اطلب الترقية"، مش بتختفي.
export function FeatureLock({ feature, labName, current, isOwner, variant = "card", className }: Props) {
  const target = planName(minPlanFor(feature));
  const href = upgradeLinkForFeature({ labName, current, feature });

  if (variant === "inline") {
    return (
      <span className={clsx("inline-flex flex-wrap items-center gap-2 text-[13px] text-muted", className)}>
        <Lock size={14} className="shrink-0" />
        <span>متاحة في باقة {target}</span>
        {isOwner ? (
          <a href={href} target="_blank" rel="noreferrer" className="font-medium text-brand underline">
            اطلب الترقية
          </a>
        ) : null}
      </span>
    );
  }

  return (
    <div
      className={clsx(
        "flex flex-col items-center gap-3 rounded-xl border border-dashed border-line bg-h-f8f9fc px-6 py-10 text-center",
        className,
      )}
    >
      <span className="flex size-11 items-center justify-center rounded-full bg-h-e9edff text-brand">
        <Lock size={22} />
      </span>
      <div>
        <h2 className="text-lg font-semibold">{FEATURE_LABELS[feature]}</h2>
        <p className="mt-1 text-[13px] text-muted">متاحة في باقة {target}.</p>
      </div>
      {isOwner ? (
        <a href={href} target="_blank" rel="noreferrer" className={buttonClass("primary")}>
          <MessageCircle size={18} />
          اطلب الترقية
        </a>
      ) : (
        <p className="text-[13px] text-muted">كلّم صاحب المعمل عشان يرقّي الباقة.</p>
      )}
    </div>
  );
}
