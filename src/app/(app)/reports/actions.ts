"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fail, text, type ActionState } from "@/lib/action-state";
import { featureBlockedMessage } from "@/lib/plan-access";
import { cairoToday, isValidIsoDate } from "@/lib/domain/dates";
import { parsePriceInput } from "@/lib/domain/pricing";
import { isExpenseCategory } from "@/lib/domain/expenses";

export async function addExpense(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireOwner();
  const blocked = await featureBlockedMessage(ctx.lab.id, "expenses");
  if (blocked) return fail(blocked);
  const category = text(formData, "category");
  const spentOn = text(formData, "spent_on");
  const note = text(formData, "note");

  const amount = parsePriceInput(text(formData, "amount"));
  if (!amount.ok || amount.value == null || amount.value <= 0) return fail("اكتب مبلغ أكبر من صفر.");
  if (!isExpenseCategory(category)) return fail("اختار نوع المصروف.");
  if (!isValidIsoDate(spentOn)) return fail("اكتب تاريخ صحيح.");

  const supabase = await createClient();
  const { error } = await supabase.from("expenses").insert({
    lab_id: ctx.lab.id,
    category,
    amount: amount.value,
    spent_on: spentOn,
    note: note ? note.slice(0, 200) : null,
    created_by: ctx.userId,
  });
  if (error) return fail("ما قدرناش نسجّل المصروف. اتأكد إن migration 006 اتنفذت.");

  revalidatePath("/reports");
  return { ok: "اتسجّل المصروف." };
}

export async function addRecurringExpense(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireOwner();
  const blocked = await featureBlockedMessage(ctx.lab.id, "recurring_expenses");
  if (blocked) return fail(blocked);
  const category = text(formData, "category");
  const note = text(formData, "note");
  const day = Number(text(formData, "day_of_month"));

  const amount = parsePriceInput(text(formData, "amount"));
  if (!amount.ok || amount.value == null || amount.value <= 0) return fail("اكتب مبلغ أكبر من صفر.");
  if (!isExpenseCategory(category)) return fail("اختار نوع المصروف.");
  if (!Number.isInteger(day) || day < 1 || day > 28) return fail("اليوم لازم يكون من 1 لـ 28.");

  const supabase = await createClient();
  const { error } = await supabase.from("recurring_expenses").insert({
    lab_id: ctx.lab.id,
    category,
    amount: amount.value,
    day_of_month: day,
    note: note ? note.slice(0, 200) : null,
    start_month: cairoToday().slice(0, 7),
    created_by: ctx.userId,
  });
  if (error) return fail("ما قدرناش نسجّل المصروف المتكرر. اتأكد إن migration 016 اتنفذت.");

  revalidatePath("/reports");
  return { ok: "اتسجّل. هيتحسب تلقائي كل شهر." };
}

export async function deleteRecurringExpense(formData: FormData): Promise<void> {
  await requireOwner();
  const id = text(formData, "recurring_id");
  if (!id) return;
  const supabase = await createClient();
  // المصروفات اللي اتسجلت قبل كده بتفضل زي ما هي، بس البند ده بيقف
  await supabase.from("recurring_expenses").delete().eq("id", id);
  revalidatePath("/reports");
}

export async function deleteExpense(formData: FormData): Promise<void> {
  await requireOwner();
  const id = text(formData, "expense_id");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("expenses").delete().eq("id", id);
  revalidatePath("/reports");
}
