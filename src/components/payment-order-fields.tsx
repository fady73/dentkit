"use client";

import { useState } from "react";
import { Field, inputClass } from "@/components/ui";

export type PayableOrder = { id: string; label: string; remaining: number };

// اختيار الطلب اللي الدفعة بتتسجل عليه + المبلغ. اختيار طلب بيملا المبلغ بالمتبقي عليه.
export function PaymentOrderFields({ orders }: { orders: PayableOrder[] }) {
  const [orderId, setOrderId] = useState(orders[0]?.id ?? "");
  const [amount, setAmount] = useState(orders[0] ? String(orders[0].remaining) : "");

  return (
    <>
      <Field label="الدفعة على أي طلب؟" hint="الدفعة بتتربط بالطلب وبتظهر عليه مدفوع. اختار «دفعة عامة» لو مش لطلب معين.">
        <select
          name="order_id"
          value={orderId}
          onChange={(event) => {
            const next = event.target.value;
            setOrderId(next);
            const order = orders.find((o) => o.id === next);
            if (order) setAmount(String(order.remaining));
          }}
          className={inputClass}
        >
          {orders.map((order) => (
            <option key={order.id} value={order.id}>
              {order.label}
            </option>
          ))}
          <option value="">دفعة عامة (تتوزع على أقدم الطلبات)</option>
        </select>
      </Field>
      <Field label="المبلغ">
        <input
          name="amount"
          inputMode="decimal"
          required
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          className={inputClass}
          dir="ltr"
        />
      </Field>
    </>
  );
}
