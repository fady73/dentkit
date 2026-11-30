// مشترك بين صفحات الدعم عند صاحب المعمل وعند الأدمن

export const SUPPORT_STATUS = {
  open: { label: "مستنية الرد", tone: "amber" },
  answered: { label: "اتردّ عليها", tone: "green" },
  closed: { label: "مقفولة", tone: "gray" },
} as const;

export type SupportStatus = keyof typeof SUPPORT_STATUS;

export function isSupportStatus(value: unknown): value is SupportStatus {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(SUPPORT_STATUS, value);
}

export function supportStatus(value: string) {
  return SUPPORT_STATUS[isSupportStatus(value) ? value : "open"];
}

export function formatSupportTime(iso: string): string {
  return new Date(iso).toLocaleString("ar-EG", {
    timeZone: "Africa/Cairo",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const SUPPORT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SUPPORT_BODY_MAX = 4000;
export const SUPPORT_SUBJECT_MAX = 120;
