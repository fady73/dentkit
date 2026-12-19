import type { TeamPerms } from "@/lib/team-perms";
import type { OrderStatus, Role } from "@/lib/domain/status";
import type { UnitType } from "@/lib/domain/pricing";

export type LabRow = {
  id: string;
  name: string;
  city: string;
  phone: string | null;
  address: string | null;
};

export type DoctorRow = {
  id: string;
  number: number;
  name: string;
  clinic: string | null;
  phone: string;
  delivery_address: string | null;
  note: string | null;
  created_at: string;
};

// نوع الشغل: الاسم والحساب والترتيب بس. السعر الافتراضي في WorkTypeRow (صاحب المعمل بس).
export type CatalogRow = {
  code: string;
  name: string;
  active: boolean;
  sort: number;
  unit_type: UnitType;
  include_pontics: boolean;
};

export type WorkTypeRow = CatalogRow & { default_price: number };

export type OrderRow = {
  id: string;
  number: number;
  doctor_id: string;
  patient_name: string;
  procedure_code: string;
  teeth: string[];
  pontics: string[];
  shade: string;
  kind: "normal" | "remake" | "repair";
  parent_id: string | null;
  status: OrderStatus;
  received_on: string;
  due_date: string;
  delivered_on: string | null;
  cancelled_at: string | null;
  price?: number;
  notes: string | null;
  created_at: string;
};

export type SessionContext = {
  userId: string;
  email: string;
  fullName: string;
  role: Role;
  lab: LabRow;
  /** صلاحيات الفني (المالك كله مسموح). migration 057 */
  perms: TeamPerms;
};

export function orderCode(number: number): string {
  return `A-${number}`;
}
