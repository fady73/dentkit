import { whatsAppLink } from "@/lib/domain/phone";
import { FEATURE_LABELS, minPlanFor, planName, purchasablePlan, type FeatureKey, type PlanKey } from "@/lib/plans";

// رقم واتساب صاحب المنصة: لسه بيستخدم للباقات اللي مفيش لها دفع أونلاين.
export const CONTACT_WHATSAPP = process.env.NEXT_PUBLIC_CONTACT_WHATSAPP || "01224999086";

// الباقات اللي ليها دفع أونلاين من XPay. لازم تطابق PAID_PLANS في /api/xpay/checkout.
const CHECKOUT_PLANS = new Set<PlanKey>(["pro"]);

const CHECKOUT_PREFIX = "/api/xpay/checkout?plan=";

/** رابط الدفع المباشر. UpgradeLink بيحوّله لـ POST على /api/xpay/checkout */
function checkoutLink(plan: PlanKey): string | null {
  return CHECKOUT_PLANS.has(plan) ? `${CHECKOUT_PREFIX}${plan}` : null;
}

/** الباقة اللي الرابط بيدفع لها، أو null لو الرابط واتساب */
export function checkoutPlanOf(href: string): PlanKey | null {
  if (!href.startsWith(CHECKOUT_PREFIX)) return null;
  const plan = href.slice(CHECKOUT_PREFIX.length) as PlanKey;
  return CHECKOUT_PLANS.has(plan) ? plan : null;
}

/** رابط الترقية: صفحة الدفع لو الباقة ليها دفع أونلاين، وإلا واتساب برسالة جاهزة */
export function upgradeLink(input: { labName: string; current: PlanKey; target: PlanKey; feature?: FeatureKey }): string {
  const target = purchasablePlan(input.target);
  const checkout = checkoutLink(target);
  if (checkout) return checkout;
  const reason = input.feature ? ` عشان أفتح «${FEATURE_LABELS[input.feature]}»` : "";
  const text =
    `أنا صاحب معمل ${input.labName}. باقتي الحالية «${planName(input.current)}» وعايز أرقّي لباقة «${planName(target)}»${reason}.`;
  return whatsAppLink(CONTACT_WHATSAPP, text);
}

export function upgradeLinkForFeature(input: { labName: string; current: PlanKey; feature: FeatureKey }): string {
  return upgradeLink({ ...input, target: minPlanFor(input.feature) });
}

/** تجديد باقة المالك بتاعها نفسها */
export function renewLink(input: { labName: string; current: PlanKey }): string {
  const checkout = checkoutLink(purchasablePlan(input.current));
  if (checkout) return checkout;
  return whatsAppLink(
    CONTACT_WHATSAPP,
    `أنا صاحب معمل ${input.labName}، عايز أجدد اشتراكي في باقة «${planName(input.current)}».`,
  );
}
