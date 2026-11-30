// تعريف واحد لعدّ الطلبات في كل الصفحات (نظرة عامة، الطلبات، الشريط العلوي، الاشتراك).
//
// الطلب "المحسوب" = مش ملغي، والمعمل أكّده (confirmed_at مش فاضي).
// - الملغي مش بيتحسب في أي رقم (ليه فلتر لوحده في صفحة الطلبات).
// - طلب الدكتور من لينكه اللي المعمل لسه ما أكّدوش مش بيتحسب لحد ما يتأكد (بيظهر في "مستني تأكيدك").
// - طلبات صفحة المعمل اللي لسه في المراجعة مش طلبات أصلًا (في order_requests) فمش بتتحسب.

import type { OrderStatus } from "@/lib/domain/status";

export type OpenOrderRow = { status: OrderStatus; due_date: string };

export type OrderCounts = {
  /** كل الطلبات المحسوبة بأي حالة (من غير الملغي ومن غير اللي مستني تأكيد) */
  total: number;
  /** المحسوب اللي لسه ما اتسلمش = قيد التنفيذ + جاهز */
  open: number;
  /** مفتوح ولسه ما جهزش (استلام/تصميم/تصنيع) */
  inProgress: number;
  /** جاهز ومستني التسليم */
  ready: number;
  /** اتسلم */
  delivered: number;
  /** مفتوح وميعاد تسليمه فات */
  late: number;
  /** مفتوح وميعاده النهارده */
  dueToday: number;
  /** ملغي (معلومة بس، مش داخل في أي رقم فوق) */
  cancelled: number;
  /** طلبات الدكاترة اللي مستنية تأكيد المعمل (مش داخلة في أي رقم فوق) */
  awaitingConfirmation: number;
};

/** شرح كل رقم بالظبط، بيتكتب تحت الرقم */
export const ORDER_COUNT_MEANING = {
  total: "كل الطلبات من البداية بأي حالة، من غير الملغي",
  open: "اللي لسه ما اتسلمش (قيد التنفيذ + جاهز)",
  inProgress: "مفتوحة ولسه ما جهزتش (استلام، تصميم، تصنيع)",
  ready: "جاهزة ومستنية التسليم",
  late: "مفتوحة وميعاد تسليمها فات",
  dueToday: "مفتوحة وميعاد تسليمها النهارده",
} as const;

export function buildOrderCounts(input: {
  openRows: readonly OpenOrderRow[];
  delivered: number;
  cancelled: number;
  awaitingConfirmation: number;
  today: string;
}): OrderCounts {
  let ready = 0;
  let late = 0;
  let dueToday = 0;
  for (const row of input.openRows) {
    if (row.status === "delivered") continue;
    if (row.status === "ready") ready += 1;
    if (row.due_date < input.today) late += 1;
    if (row.due_date === input.today) dueToday += 1;
  }
  const open = input.openRows.filter((row) => row.status !== "delivered").length;
  return {
    total: open + input.delivered,
    open,
    inProgress: open - ready,
    ready,
    delivered: input.delivered,
    late,
    dueToday,
    cancelled: input.cancelled,
    awaitingConfirmation: input.awaitingConfirmation,
  };
}
