import type { Metadata } from "next";
import { ContactLine, LegalSection, LegalShell } from "@/components/legal-shell";

export const metadata: Metadata = {
  title: "حذف البيانات",
  description: "إزاي تطلب حذف بياناتك من النظام.",
};

export default function DataDeletionPage() {
  return (
    <LegalShell title="حذف البيانات">
      <LegalSection title="إزاي تطلب حذف بياناتك">
        <ol className="list-decimal space-y-1 pr-5">
          <li>
            ابعت رسالة على <ContactLine /> بعنوان «طلب حذف بيانات».
          </li>
          <li>اكتب اسمك، واسم المعمل، ورقم الهاتف أو الإيميل المرتبط بالحساب، عشان نعرف نلاقي البيانات.</li>
          <li>هنأكد الطلب ونحذف البيانات خلال 30 يوم كحد أقصى، وهنبعتلك تأكيد بعد الحذف.</li>
        </ol>
      </LegalSection>

      <LegalSection title="ربط الواتساب">
        <p>
          لو ربطت رقم واتساب بالنظام، تقدر تفصله بنفسك من صفحة الواتساب بزرار «فصل الرقم». ده بيمسح التوكن المشفر من
          النظام فوراً.
        </p>
      </LegalSection>

      <LegalSection title="إيه اللي هيتحذف">
        <ul className="list-disc space-y-1 pr-5">
          <li>حساب المستخدم وبياناته الشخصية.</li>
          <li>الدكاترة والعيادات والطلبات والمرفقات والملاحظات المرتبطة بالحساب.</li>
          <li>توكنات واتساب وسجل الرسائل.</li>
        </ul>
      </LegalSection>

      <LegalSection title="إيه اللي ممكن يتحفظ">
        <p>
          بعض السجلات المالية والفواتير بنحتفظ بيها للمدة اللي يحددها القانون، عشان الالتزامات الضريبية والمحاسبية. بعد
          المدة دي بتتحذف كمان.
        </p>
      </LegalSection>

      <LegalSection title="بيانات Meta">
        <p>
          لو حصلت أي بيانات من حساب Facebook أو Meta أثناء الربط، بنحذفها مع الحساب، ومش بنحتفظ بيها بعد الفصل.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
