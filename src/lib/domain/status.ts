import { addDays } from "@/lib/domain/dates";

// حالات الطلب: خط واحد بالترتيب، والحالات الجانبية ليست جزء منه.

export const ORDER_STATUSES = [
  "receive",
  "design",
  "manufacture",
  "ready",
  "delivered",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type Role = "owner" | "technician";

export function seesMoney(role: Role): boolean {
  return role === "owner";
}

export const STATUS_LABELS: Record<OrderStatus, string> = {
  receive: "استلام",
  design: "تصميم",
  manufacture: "تصنيع",
  ready: "جاهز",
  delivered: "اتسلم",
};

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === "string" && (ORDER_STATUSES as readonly string[]).includes(value);
}

export function statusIndex(status: OrderStatus): number {
  return ORDER_STATUSES.indexOf(status);
}

export type TransitionResult = { ok: true } | { ok: false; reason: string };

export function checkTransition(input: {
  from: OrderStatus;
  to: OrderStatus;
  cancelled: boolean;
  role: Role;
}): TransitionResult {
  if (input.cancelled) {
    return { ok: false, reason: "الطلب ملغى، مفيش تغيير حالة." };
  }
  if (input.from === input.to) {
    return { ok: false, reason: "الطلب already في الحالة دي." };
  }
  const backwards = statusIndex(input.to) < statusIndex(input.from);
  if (backwards && input.role === "technician") {
    return { ok: false, reason: "الرجوع لحالة أقدم لصاحب المعمل بس." };
  }
  return { ok: true };
}

// الحالات اللي تظهر في لوحة تغيير الحالة
export function availableTargets(input: {
  from: OrderStatus;
  cancelled: boolean;
  role: Role;
}): OrderStatus[] {
  if (input.cancelled) return [];
  return ORDER_STATUSES.filter((status) => {
    if (status === input.from) return false;
    if (statusIndex(status) > statusIndex(input.from)) return true;
    return input.role !== "technician";
  });
}

export function nextStatus(from: OrderStatus): OrderStatus | null {
  const index = statusIndex(from);
  return index < ORDER_STATUSES.length - 1 ? ORDER_STATUSES[index + 1] : null;
}

// متأخر: ميعاد التسليم فات والطلب لسه مش متسلم ومش ملغي
export function isLate(input: {
  dueDate: string;
  status: OrderStatus;
  cancelled: boolean;
  today: string;
  /** طلب الدكتور لسه المعمل ما أكّدوش، فالتأخير ما يبدأش */
  awaitingLab?: boolean;
}): boolean {
  if (input.awaitingLab) return false;
  return !input.cancelled && input.status !== "delivered" && input.dueDate < input.today;
}

// مهلة المعمل بتبدأ من التأكيد: أيام الانتظار تتضاف على تاريخ التسليم
export function dueDateAfterConfirm(input: { receivedOn: string; dueDate: string; confirmedOn: string }): string {
  const wait = Math.round((Date.parse(input.confirmedOn) - Date.parse(input.receivedOn)) / 86_400_000);
  if (!Number.isFinite(wait) || wait <= 0) return input.dueDate;
  return addDays(input.dueDate, wait);
}

export type StatusTone = "gray" | "blue" | "teal" | "green" | "dark" | "red";

export const STATUS_TONE: Record<OrderStatus, StatusTone> = {
  receive: "gray",
  design: "teal",
  manufacture: "blue",
  ready: "green",
  delivered: "dark",
};
