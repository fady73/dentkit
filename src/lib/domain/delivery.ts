import { formatRelativeDay } from "@/lib/domain/dates";
import type { OrderStatus } from "@/lib/domain/status";

/**
 * خانة "التسليم" في الجداول: الطلب المتسلم بيعرض يوم التسليم الفعلي بدل الميعاد المتوقع.
 * deliveredOn بيتملى من الداتابيز لما الحالة تبقى "اتسلم" (028 + 048).
 */
export function deliveryLabel(input: {
  status: OrderStatus;
  dueDate: string;
  deliveredOn?: string | null;
  today: string;
}): { text: string; delivered: boolean } {
  if (input.status === "delivered") {
    if (!input.deliveredOn) return { text: "اتسلم", delivered: true };
    const day = formatRelativeDay(input.deliveredOn, input.today);
    const isRelative = day === "اليوم" || day === "أمس" || day === "بكرة";
    return { text: isRelative ? `اتسلم ${day === "اليوم" ? "النهارده" : day}` : `اتسلم يوم ${day}`, delivered: true };
  }
  return { text: formatRelativeDay(input.dueDate, input.today), delivered: false };
}
