// صلاحيات الفني (migration 057). المالك دايمًا كله مسموح.
// الفرض الحقيقي في الداتابيز (my_perm + triggers + RLS)، والواجهة بتخبّي اللي مش مسموح بس.

export type TeamPerms = { createOrders: boolean; changeStatus: boolean; allOrders: boolean };

export const ALL_PERMS: TeamPerms = { createOrders: true, changeStatus: true, allOrders: true };

export const PERM_KEYS = ["createOrders", "changeStatus", "allOrders"] as const;
export type PermKey = (typeof PERM_KEYS)[number];

/** اسم العمود في profiles */
export const PERM_COLUMN: Record<PermKey, "can_create_orders" | "can_change_status" | "sees_all_orders"> = {
  createOrders: "can_create_orders",
  changeStatus: "can_change_status",
  allOrders: "sees_all_orders",
};

export const PERM_LABELS: Record<PermKey, { title: string; off: string }> = {
  createOrders: { title: "يسجّل طلبات جديدة", off: "مش بيسجّل طلبات" },
  changeStatus: { title: "يغيّر حالة الطلب", off: "مش بيغيّر الحالة" },
  allOrders: { title: "يشوف كل طلبات المعمل", off: "بيشوف المسندة له بس" },
};

type PermRow = {
  can_create_orders?: boolean | null;
  can_change_status?: boolean | null;
  sees_all_orders?: boolean | null;
};

/** صلاحيات من صف profiles. العمود الناقص (قبل 057) = مسموح زي السلوك القديم */
export function permsFrom(role: string, row: PermRow | null | undefined): TeamPerms {
  if (role === "owner" || !row) return ALL_PERMS;
  return {
    createOrders: row.can_create_orders !== false,
    changeStatus: row.can_change_status !== false,
    allOrders: row.sees_all_orders !== false,
  };
}

/** رسائل أخطاء الـ triggers */
export function permErrorMessage(message: string | null | undefined): string | null {
  if (!message) return null;
  if (message.includes("perm_create_orders")) return "صاحب المعمل مش مدّيك صلاحية تسجيل طلبات جديدة.";
  if (message.includes("perm_change_status")) return "صاحب المعمل مش مدّيك صلاحية تغيير حالة الطلب.";
  return null;
}
