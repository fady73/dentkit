"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/session";

import { ONBOARDING_COOKIE } from "@/lib/onboarding";

// صاحب المعمل يقفل كارت "جهّز معملك في 3 خطوات"
export async function skipOnboarding(): Promise<void> {
  await requireOwner();
  const store = await cookies();
  store.set(ONBOARDING_COOKIE, "1", {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    httpOnly: true,
    sameSite: "lax",
    secure: true,
  });
  revalidatePath("/today");
}
