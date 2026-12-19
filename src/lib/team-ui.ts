// أنواع ورسائل واجهة الفريق (مشتركة بين الـ server actions والمكوّنات).
export type TeamActionResult =
  | { ok: true; email?: string; warning?: string }
  | { ok: false; error: string; code?: string };

// أكواد الرسايل اللي بتتبعت في الرابط بعد إيقاف/تفعيل/مسح (أكواد بس، مفيش نص حر في الرابط)
export type TeamFlash =
  | "suspended"
  | "suspended_warn"
  | "activated"
  | "deleted"
  | "archived"
  | "limit"
  | "rate"
  | "forbidden"
  | "not_found"
  | "perms"
  | "invite_revoked"
  | "failed";

export const TEAM_FLASH_CODES: readonly TeamFlash[] = [
  "suspended",
  "suspended_warn",
  "activated",
  "deleted",
  "archived",
  "limit",
  "rate",
  "forbidden",
  "not_found",
  "perms",
  "invite_revoked",
  "failed",
];

export function isTeamFlash(value: string | undefined): value is TeamFlash {
  return Boolean(value) && (TEAM_FLASH_CODES as readonly string[]).includes(value as string);
}

/** رسالة الواتساب للفني: رابط الدخول والإيميل والباسورد */
export function technicianWhatsAppText(input: {
  fullName: string;
  labName: string;
  loginUrl: string;
  email: string;
  password: string;
}): string {
  return [
    `أهلاً ${input.fullName}،`,
    `اتعمللك حساب على DentKit لمعمل ${input.labName}.`,
    `رابط الدخول: ${input.loginUrl}`,
    `الإيميل: ${input.email}`,
    `كلمة المرور: ${input.password}`,
    "تقدر تغيّر كلمة المرور بعد الدخول من «حسابي».",
  ].join("\n");
}

export function whatsAppShareLink(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
