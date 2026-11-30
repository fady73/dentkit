import type { Metadata } from "next";
import { ContactLine, LegalSection, LegalShell } from "@/components/legal-shell";

export const metadata: Metadata = {
  title: "شروط الاستخدام",
  description: "شروط استخدام نظام إدارة المعمل.",
};

export default function TermsPage() {
  return (
    <LegalShell title="شروط الاستخدام">
      <LegalSection title="قبول الشروط">
        <p>باستخدامك للنظام إنت بتوافق على الشروط دي. لو مش موافق، ماتستخدمش النظام.</p>
      </LegalSection>

      <LegalSection title="الخدمة">
        <p>
          النظام بيوفر إدارة طلبات معامل الأسنان: الطلبات، والدكاترة، والأسعار، والحسابات، والتسليم، وتتبع الطلب للدكتور،
          ورسائل واتساب اختيارية.
        </p>
      </LegalSection>

      <LegalSection title="الحساب">
        <p>
          إنت مسؤول عن حسابك وكلمة السر بتاعتك، وعن كل اللي بيتعمل من حسابك. لازم تبلغنا فوراً لو حصل استخدام غير مصرح به.
        </p>
      </LegalSection>

      <LegalSection title="الاستخدام المقبول">
        <ul className="list-disc space-y-1 pr-5">
          <li>ماتستخدمش النظام في أي حاجة غير قانونية.</li>
          <li>ماتبعتش رسائل مزعجة أو غير مطلوبة للدكاترة.</li>
          <li>رسائل واتساب لازم تلتزم بسياسات Meta وWhatsApp Business.</li>
        </ul>
      </LegalSection>

      <LegalSection title="البيانات والحسابات المالية">
        <p>
          المعمل مسؤول عن دقة البيانات اللي بيدخلها، وعن الأسعار والفواتير والمدفوعات. النظام بيحسب ويعرض، لكن القرار
          والتعامل مع الدكاترة بتاع المعمل.
        </p>
      </LegalSection>

      <LegalSection title="توفر الخدمة">
        <p>
          بنبذل جهدنا عشان الخدمة تشتغل باستمرار، لكن ممكن يحصل توقف مؤقت للصيانة أو لأسباب خارجة عن إرادتنا.
        </p>
      </LegalSection>

      <LegalSection title="إنهاء الخدمة">
        <p>ممكن تقفل حسابك في أي وقت. ولنا الحق نوقف الحساب لو حصل إساءة استخدام واضحة.</p>
      </LegalSection>

      <LegalSection title="التعديلات">
        <p>ممكن نعدل الشروط دي. هنحدّث تاريخ آخر تحديث في الصفحة، واستمرارك في الاستخدام معناه إنك وافقت على التعديل.</p>
      </LegalSection>

      <LegalSection title="التواصل">
        <p>
          لأي استفسار: <ContactLine />
        </p>
      </LegalSection>
    </LegalShell>
  );
}
