import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// أي إجراء مدمّر لازم يعدّي على موديل تأكيد (ConfirmDelete أو ConfirmButton) ومايتنفذش بضغطة واحدة.
const DESTRUCTIVE = [
  "cancelOrder",
  "resetOrderPrice",
  "disconnectDrive",
  "suspendTechnician",
  "suspendLab",
  "setUserPassword",
  "changeLabOwner",
  "deleteOrder",
  "deletePayment",
  "deleteExpense",
  "deleteRecurringExpense",
  "deleteTicket",
  "deleteFile",
  "removeTechnician",
  "downgradeToTrial",
  "cancelRenewal",
  "regenerateDoctorLink",
  "disconnectWhatsapp",
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (path.endsWith(".tsx")) out.push(path);
  }
  return out;
}

const files = walk(join(process.cwd(), "src")).filter((file) => !file.endsWith("confirm-delete.tsx"));

describe("الإجراءات المدمّرة بتعدّي على موديل تأكيد", () => {
  it("فورم بيستدعي إجراء مدمّر لازم يكون فيه ConfirmButton", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const code = readFileSync(file, "utf8");
      for (const match of code.matchAll(/<form\b[^>]*\baction=\{([^}]*)\}[^>]*>([\s\S]*?)<\/form>/g)) {
        const [, action, body] = match;
        const hit = DESTRUCTIVE.find((name) => new RegExp(`\\b${name}\\b`).test(action));
        if (hit && !/<ConfirmButton\b/.test(body)) offenders.push(`${file}: ${hit}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("الإجراء المدمّر مايتحطش على <button formAction> ولا onClick مباشر", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const code = readFileSync(file, "utf8");
      for (const name of DESTRUCTIVE) {
        if (new RegExp(`formAction=\\{${name}\\}|onClick=\\{[^}]*\\b${name}\\b`).test(code)) offenders.push(`${file}: ${name}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
