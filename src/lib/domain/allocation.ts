import { round2 } from "@/lib/domain/billing";

export type AllocOrder = {
  id: string;
  price: number;
  /** الطلب اتسلم (بيدخل في فواتير الدكتور) */
  delivered: boolean;
  deliveredOn: string | null;
  number: number;
};

export type AllocPayment = {
  amount: number;
  /** لو الدفعة مربوطة بطلب معين */
  orderId: string | null;
};

export type OrderPaid = {
  paid: number;
  remaining: number;
};

// توزيع الدفعات على طلبات الدكتور، عشان كل طلب يبان مدفوع كام وباقي كام:
// 1. الدفعة المربوطة بطلب بتتخصم منه الأول (وأي زيادة على سعره بتتحول لرصيد عام).
// 2. باقي الدفعات (العامة + الزيادة) بتتوزع على الطلبات اللي اتسلمت، من الأقدم للأحدث (FIFO)،
//    وده نفس ترتيب حساب المتأخرات في صفحة المستحقات.
// 3. اللي يفضل بعد كده رصيد للدكتور عندنا (credit).
// الطلبات الملغية ما بتتبعتش لهنا.
export function allocateOrderPayments(
  orders: readonly AllocOrder[],
  payments: readonly AllocPayment[],
): { byOrder: Record<string, OrderPaid>; credit: number } {
  const known = new Set(orders.map((order) => order.id));
  const direct = new Map<string, number>();
  let pool = 0;

  for (const payment of payments) {
    if (payment.orderId && known.has(payment.orderId)) {
      direct.set(payment.orderId, round2((direct.get(payment.orderId) ?? 0) + payment.amount));
    } else {
      pool = round2(pool + payment.amount);
    }
  }

  const paid = new Map<string, number>();
  for (const order of orders) {
    const applied = Math.min(order.price, direct.get(order.id) ?? 0);
    paid.set(order.id, round2(applied));
    pool = round2(pool + ((direct.get(order.id) ?? 0) - applied));
  }

  const queue = orders
    .filter((order) => order.delivered)
    .sort((a, b) => {
      const byDate = (a.deliveredOn ?? "").localeCompare(b.deliveredOn ?? "");
      return byDate !== 0 ? byDate : a.number - b.number;
    });
  for (const order of queue) {
    if (pool <= 0) break;
    const need = round2(order.price - (paid.get(order.id) ?? 0));
    if (need <= 0) continue;
    const applied = Math.min(need, pool);
    paid.set(order.id, round2((paid.get(order.id) ?? 0) + applied));
    pool = round2(pool - applied);
  }

  const byOrder: Record<string, OrderPaid> = {};
  for (const order of orders) {
    const value = paid.get(order.id) ?? 0;
    byOrder[order.id] = { paid: value, remaining: Math.max(round2(order.price - value), 0) };
  }
  return { byOrder, credit: Math.max(pool, 0) };
}
