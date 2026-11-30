import type { SupabaseClient } from "@supabase/supabase-js";
import { recurringDue } from "@/lib/domain/expenses";

// بيسجّل المصروفات المتكررة المستحقة (إيجار، مرتبات...) لحد النهارده.
// بيتنده عليه لما صاحب المعمل يفتح صفحة المصروفات، ومش بيكرر أي شهر اتسجل قبل كده.
// لو الجدول لسه ما اتعملش (migration 016) بيتجاهل من غير ما يوقّف الصفحة.
export async function applyRecurringExpenses(supabase: SupabaseClient, labId: string, today: string): Promise<void> {
  const { data: rules, error } = await supabase
    .from("recurring_expenses")
    .select("id, category, amount, day_of_month, note, start_month, last_applied_month");
  if (error || !rules?.length) return;

  for (const rule of rules) {
    const due = recurringDue(
      { startMonth: rule.start_month, lastAppliedMonth: rule.last_applied_month, dayOfMonth: rule.day_of_month },
      today,
    );
    if (!due.length) continue;

    const { error: insertError } = await supabase.from("expenses").upsert(
      due.map(({ month, spentOn }) => ({
        lab_id: labId,
        category: rule.category,
        amount: rule.amount,
        spent_on: spentOn,
        note: rule.note ?? "مصروف متكرر",
        recurring_id: rule.id,
        recurring_month: month,
      })),
      { onConflict: "recurring_id,recurring_month", ignoreDuplicates: true },
    );
    if (insertError) continue;
    await supabase.from("recurring_expenses").update({ last_applied_month: due[due.length - 1].month }).eq("id", rule.id);
  }
}
