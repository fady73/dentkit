import { CircleDollarSign, Landmark, Smartphone, Zap, type LucideIcon } from "lucide-react";
import type { ClaimMethod } from "@/lib/domain/payment-claims";

const ICONS: Record<ClaimMethod, LucideIcon> = {
  instapay: Zap,
  vodafone_cash: Smartphone,
  bank_transfer: Landmark,
  other: CircleDollarSign,
};

// أيقونة طريقة الدفع. أي طريقة غير معروفة بتاخد أيقونة "أخرى".
export function ClaimMethodIcon({ method, size = 16 }: { method: string; size?: number }) {
  const Icon = ICONS[method as ClaimMethod] ?? CircleDollarSign;
  return <Icon size={size} strokeWidth={1.8} />;
}
