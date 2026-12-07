import type { ReactNode } from "react";
import { checkoutPlanOf } from "@/lib/plan-upgrade";

// زرار الترقية: لو الباقة ليها دفع أونلاين بيعمل POST على /api/xpay/checkout
// ويودّي على صفحة دفع XPay على طول. غير كده رابط واتساب في تاب جديد.
export function UpgradeLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const plan = checkoutPlanOf(href);
  if (plan) {
    return (
      <form action="/api/xpay/checkout" method="post" className="contents">
        <input type="hidden" name="plan" value={plan} />
        <button type="submit" className={className}>
          {children}
        </button>
      </form>
    );
  }
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {children}
    </a>
  );
}
