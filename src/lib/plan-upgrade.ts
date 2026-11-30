import { whatsAppLink } from "@/lib/domain/phone";
import { FEATURE_LABELS, minPlanFor, planName, type FeatureKey, type PlanKey } from "@/lib/plans";

// رقم واتساب صاحب المنصة اللي العميل بيطلب منه الترقية (من إعدادات السيرفر).
// صاحب المنصة بيغيّر الباقة من لوحة /admin، مفيش دفع ولا أسعار جوه التطبيق.
export const CONTACT_WHATSAPP = process.env.NEXT_PUBLIC_CONTACT_WHATSAPP || "01224999086";

/** رابط واتساب برسالة جاهزة: اسم المعمل والباقة الحالية والمطلوبة */
export function upgradeLink(input: { labName: string; current: PlanKey; target: PlanKey; feature?: FeatureKey }): string {
  const reason = input.feature ? ` عشان أفتح «${FEATURE_LABELS[input.feature]}»` : "";
  const text =
    `أنا صاحب معمل ${input.labName}. باقتي الحالية «${planName(input.current)}» وعايز أرقّي لباقة «${planName(input.target)}»${reason}.`;
  return whatsAppLink(CONTACT_WHATSAPP, text);
}

export function upgradeLinkForFeature(input: { labName: string; current: PlanKey; feature: FeatureKey }): string {
  return upgradeLink({ ...input, target: minPlanFor(input.feature) });
}

/** تجديد باقة المالك بتاعها نفسها */
export function renewLink(input: { labName: string; current: PlanKey }): string {
  return whatsAppLink(
    CONTACT_WHATSAPP,
    `أنا صاحب معمل ${input.labName}، عايز أجدد اشتراكي في باقة «${planName(input.current)}».`,
  );
}
