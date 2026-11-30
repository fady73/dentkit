import { formatBalance } from "./balance";
import { formatEGP } from "./billing";
import { formatDateAr } from "./dates";

export type MessageKind = "order_received" | "order_ready" | "month_balance" | "custom" | "payment_reminder";

export const MESSAGE_KIND_LABELS: Record<MessageKind, string> = {
  order_received: "تأكيد استلام",
  order_ready: "طلب جاهز",
  month_balance: "رصيد الشهر",
  custom: "رسالة",
  payment_reminder: "تذكير دفع",
};

function withLink(body: string, url?: string) {
  return url ? `${body}\n${url}` : body;
}

export function orderReceivedMessage(input: {
  number: string;
  procedure: string;
  dueDate: string;
  url?: string;
}): string {
  return withLink(`تم استلام طلب ${input.number}، ${input.procedure}، التسليم ${formatDateAr(input.dueDate)}.`, input.url);
}

export function orderReadyMessage(input: { number: string; patient?: string; url?: string }): string {
  const patient = input.patient?.trim();
  const who = patient ? `، المريض ${patient}،` : "";
  return withLink(`طلب ${input.number}${who} جاهز للاستلام.`, input.url);
}

export function monthBalanceMessage(input: { monthLabel: string; remaining: number; url?: string }): string {
  // remaining بالإشارة: موجب = عليه، سالب = له رصيد عند المعمل
  const view = formatBalance(input.remaining, "doctor");
  if (view.kind === "credit") {
    return withLink(`فاتورة ${input.monthLabel}: ${view.text} عند المعمل، بيتخصم من الطلبات الجاية.`, input.url);
  }
  if (view.kind === "settled") {
    return withLink(`فاتورة ${input.monthLabel}: الحساب خالص، مفيش باقي.`, input.url);
  }
  return withLink(`فاتورة ${input.monthLabel}: الباقي ${formatEGP(view.amount)}.`, input.url);
}

// تذكير بالمستحق. الرابط بيفتح بوابة الدكتور (الحساب + أرقام الدفع + رفع الإيصال).
export function paymentReminderMessage(input: { doctorName: string; remaining: number; url?: string }): string {
  return withLink(
    `مرحبًا دكتور ${input.doctorName}، عليك مستحقات بقيمة ${formatEGP(input.remaining)}. تقدر تدفع عن طريق InstaPay أو فودافون كاش، وتبعت صورة التحويل من الرابط ده.`,
    input.url,
  );
}

export function withLabSignature(body: string, labName: string): string {
  return `${body}\n— ${labName}`;
}
