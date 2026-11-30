import type { Metadata } from "next";
import { ContactLine, LegalSection, LegalShell } from "@/components/legal-shell";

export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description: "إزاي نجمع بياناتك ونستخدمها ونحميها.",
};

export default function PrivacyPage() {
  return (
    <LegalShell title="سياسة الخصوصية">
      <LegalSection title="مقدمة">
        <p>
          التطبيق ده نظام لإدارة طلبات معامل الأسنان: الطلبات، والدكاترة، والحسابات، والتسليم، ورسائل الواتساب للدكاترة.
          السياسة دي بتوضح البيانات اللي بنجمعها وليه، ومين بيشوفها.
        </p>
      </LegalSection>

      <LegalSection title="البيانات اللي بنجمعها">
        <ul className="list-disc space-y-1 pr-5">
          <li>بيانات حساب المعمل: الاسم، البريد الإلكتروني، وكلمة السر (مشفرة).</li>
          <li>بيانات الدكاترة والعيادات: الاسم، رقم الهاتف، العنوان، وملاحظات يكتبها المعمل.</li>
          <li>بيانات الحالات: اسم المريض (أول اسم بس في بوابة الدكتور)، والسن والتركيب، والمواعيد.</li>
          <li>بيانات الواتساب: رقم المعمل المربوط، وأرقام المستلمين، وحالة الرسائل (اتبعتت، اتسلمت، فشلت).</li>
        </ul>
      </LegalSection>

      <LegalSection title="إزاي نستخدم البيانات">
        <p>نستخدمها عشان نشغّل النظام بس: نتابع الطلبات، ونحسب الحسابات، ونبعت رسائل الحالة والتذكير للدكاترة اللي المعمل فعّل لهم الخدمة.</p>
        <p>مش بنبيع بيانات، ومش بنستخدمها لإعلانات.</p>
      </LegalSection>

      <LegalSection title="مين بيشوف البيانات">
        <ul className="list-disc space-y-1 pr-5">
          <li>المعمل نفسه، وبس الموظفين اللي هو ضافهم.</li>
          <li>مزوّدي الخدمة اللي بيشغّلوا النظام: Supabase (قاعدة البيانات)، Vercel (الاستضافة)، وMeta/WhatsApp (إرسال الرسائل).</li>
        </ul>
      </LegalSection>

      <LegalSection title="الحماية">
        <p>
          كل الاتصالات بتتم عبر HTTPS. توكنات واتساب بتتخزن مشفرة، وصفحات التتبع وبوابة الدكتور بتستخدم روابط سرية طويلة
          مش بتتفهرس في محركات البحث.
        </p>
      </LegalSection>

      <LegalSection title="المدة والحذف">
        <p>
          بنحتفظ بالبيانات طول ما الحساب شغال. تقدر تطلب حذف بياناتك في أي وقت من صفحة{" "}
          <a href="/data-deletion" className="font-medium text-h-0f6e6b underline">
            حذف البيانات
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection title="التواصل">
        <p>
          لأي سؤال عن الخصوصية: <ContactLine />
        </p>
      </LegalSection>
    </LegalShell>
  );
}
