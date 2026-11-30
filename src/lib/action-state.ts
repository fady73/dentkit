export type ActionState = { error?: string; ok?: string } | null;

export function fail(error: string): ActionState {
  return { error };
}

export function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

// يمنع الروابط الخارجية بعد تسجيل الدخول
export function safeNext(value: string | null | undefined, fallback = "/today"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  return value;
}
