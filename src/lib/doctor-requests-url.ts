// طلبات صفحة المعمل بتنزل أوردرات عادية في /orders لوحدها. فلتر "من صفحة المعمل" (/orders?status=requests)
// بيعرض الأوردرات دي، وفوق صفحة الطلبات شريط صغير بالطلبات اللي ما اتحوّلتش (حد الباقة مثلًا) ومحتاجة مراجعة.
// صفحة /requests القديمة اتلغت، وأي رابط قديم (بوكمارك، رسالة واتساب، إشعار) بيتحوّل لهنا.

/** فلتر الأوردرات اللي جاية من صفحة المعمل */
export const DOCTOR_REQUESTS_HREF = "/orders?status=requests";

/** عداد خانة "الطلبات" في السايدبار = طلبات مستلمة لسه متبدأتش + طلبات من صفحة المعمل محتاجة مراجعة */
export function ordersBadgeCount(received: number, pendingDoctorRequests: number): number {
  const safe = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  return safe(received) + safe(pendingDoctorRequests);
}

/** وجهة الرابط القديم /requests (أي تاب قديم: جديدة/اتقبلت/اترفضت/انتهت) */
export function legacyRequestsTarget(): string {
  return DOCTOR_REQUESTS_HREF;
}

/**
 * إشعارات قديمة مخزّنة في lab_notifications (الافتراضي في migrations 037/040/045 هو /requests):
 * بنحوّلها وقت القراءة من غير ما نعدّل الـ migrations.
 */
export function resolveLegacyInternalUrl(url: string): string {
  if (!/^\/requests\/?(?:\?.*)?(?:#.*)?$/.test(url)) return url;
  return DOCTOR_REQUESTS_HREF;
}
