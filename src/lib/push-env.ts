// دوال مشتركة لشاشات تفعيل الإشعارات في المتصفح (للدكتور وللموظفين). للمتصفح بس.

export type PushPlatform = "ios" | "android" | "desktop";

export function detectPlatform(): PushPlatform {
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  if (/android/i.test(ua)) return "android";
  return "desktop";
}

export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

// الخطوات بتختلف حسب الجهاز. المتصفح مش بيسمح بإعادة طلب الإذن بعد القفل، فالمستخدم لازم يغيّرها بنفسه.
export const DENIED_STEPS: Record<PushPlatform, string[]> = {
  ios: [
    "اقفل الصفحة وافتح الإعدادات في الموبايل.",
    "اختار «الإشعارات»، وبعدين اسم التطبيق اللي ضفته للشاشة الرئيسية.",
    "فعّل «السماح بالإشعارات»، وارجع للصفحة واضغط «عدّلت الإعدادات، تحقق».",
  ],
  android: [
    "في Chrome اضغط النقطتين فوق على اليمين.",
    "اختار «الإعدادات» > «إعدادات الموقع» > «الإشعارات».",
    "دوّر على الموقع ده وفعّل «السماح»، وارجع للصفحة واضغط «عدّلت الإعدادات، تحقق».",
  ],
  desktop: [
    "اضغط أيقونة القفل جنب عنوان الصفحة.",
    "اختار «الإشعارات» وغيّرها لـ «السماح».",
    "حدّث الصفحة واضغط «عدّلت الإعدادات، تحقق».",
  ],
};

/** المنصة اللي بتتسجل في الداتابيز (web / android / ios) */
export function storedPlatform(platform: PushPlatform): "web" | "android" | "ios" {
  return platform === "desktop" ? "web" : platform;
}

// مفاتيح localStorage لإشعارات الموظفين على الجهاز ده
export const PUSH_TOKEN_KEY = "dentkit-push-token"; // توكن الجهاز اللي اتسجل (بيتبعت وقت تسجيل الخروج)
export const PUSH_OFF_KEY = "dentkit-push-off"; // الموظف قفل الإشعارات بإيده على الجهاز ده
export const PUSH_SNOOZE_KEY = "dentkit-push-snoozed-at"; // وقت إخفاء البانر

/** "إخفاء" للبانر بيشتغل 3 أيام */
export const BANNER_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

export function bannerSnoozed(stored: string | null, now: number): boolean {
  if (!stored) return false;
  const at = Number(stored);
  return Number.isFinite(at) && now - at < BANNER_SNOOZE_MS && now >= at;
}
