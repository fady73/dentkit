import { whatsAppLink } from "@/lib/domain/phone";
import { FEATURE_LABELS, minPlanFor, planName, purchasablePlan, type FeatureKey, type PlanKey } from "@/lib/plans";

// رقم واتساب صاحب المنصة: كل طلبات الاشتراك والتجديد بتوصله برسالة جاهزة.
export const CONTACT_WHATSAPP = process.env.NEXT_PUBLIC_CONTACT_WHATSAPP || "01224999086";

/** رابط الترقية: واتساب برسالة جاهزة */
export function upgradeLink(input: { labName: string; current: PlanKey; target: PlanKey; feature?: FeatureKey }): string {
  const target = purchasablePlan(input.target);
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
  return whatsAppLink(
    CONTACT_WHATSAPP,
    `أنا صاحب معمل ${input.labName}، عايز أجدد اشتراكي في باقة «${planName(purchasablePlan(input.current))}».`,
  );
}

/** طلب اشتراك جديد في DentKit */
export function subscribeLink(labName: string): string {
  return whatsAppLink(CONTACT_WHATSAPP, `أنا صاحب معمل ${labName}، عايز أشترك في DentKit (800 جنيه شهريًا).`);
}
