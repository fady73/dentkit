import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";

export default async function ExpensesPage() {
  const ctx = await requireSession();
  redirect(ctx.role === "technician" ? "/orders" : "/reports");
}
