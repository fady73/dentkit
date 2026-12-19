// حمل شغل الفريق: لكل مسند له، كام طلب مفتوح ومتأخر ومطلوب النهارده وجاهز، وكام اتسلم الشهر ده.
// دالة صافية (من غير داتابيز) عشان تتختبر.

export type WorkloadOrder = {
  assigned_to: string | null;
  status: string;
  due_date: string;
};

export type WorkloadPerson = { id: string; name: string; role: "owner" | "technician" };

export type WorkloadRow = {
  id: string | null;
  name: string;
  role: "owner" | "technician" | "none";
  open: number;
  late: number;
  dueToday: number;
  ready: number;
  deliveredThisMonth: number;
};

function empty(id: string | null, name: string, role: WorkloadRow["role"]): WorkloadRow {
  return { id, name, role, open: 0, late: 0, dueToday: 0, ready: 0, deliveredThisMonth: 0 };
}

/**
 * openOrders: الطلبات المفتوحة (مش متسلمة، مش ملغية، ومتأكدة).
 * deliveredAssignees: assigned_to لكل طلب اتسلم الشهر ده.
 * الفني اللي مش في people (اتوقف) بيظهر باسم "فني موقوف" لو لسه عليه شغل.
 */
export function buildWorkload(input: {
  people: readonly WorkloadPerson[];
  openOrders: readonly WorkloadOrder[];
  deliveredAssignees: readonly (string | null)[];
  today: string;
}): { rows: WorkloadRow[]; unassigned: WorkloadRow } {
  const byId = new Map<string, WorkloadRow>();
  for (const person of input.people) byId.set(person.id, empty(person.id, person.name, person.role));
  const unassigned = empty(null, "مش متسندة لحد", "none");

  const rowFor = (id: string | null): WorkloadRow => {
    if (!id) return unassigned;
    let row = byId.get(id);
    if (!row) {
      row = empty(id, "فني موقوف", "technician");
      byId.set(id, row);
    }
    return row;
  };

  for (const order of input.openOrders) {
    const row = rowFor(order.assigned_to);
    row.open += 1;
    if (order.status === "ready") row.ready += 1;
    else if (order.due_date < input.today) row.late += 1;
    if (order.due_date === input.today && order.status !== "ready") row.dueToday += 1;
  }
  for (const id of input.deliveredAssignees) rowFor(id).deliveredThisMonth += 1;

  // الفنيين الأول بالأكتر شغلًا، والمالك في الآخر
  const rows = [...byId.values()].sort((a, b) =>
    a.role === b.role ? b.open - a.open || a.name.localeCompare(b.name, "ar") : a.role === "owner" ? 1 : -1,
  );
  return { rows, unassigned };
}
