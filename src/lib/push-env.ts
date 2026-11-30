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
export const PUSH_SYNCED_AT_KEY = "dentkit-push-synced-at"; // آخر مرة التوكن اتسجل على السيرفر

/** التسجيل على السيرفر بيتعاد مرة كل يوم حتى لو التوكن ما اتغيرش (بيصلّح أي سطر اتمسح) */
export const PUSH_RESYNC_MS = 24 * 60 * 60 * 1000;

/** محتاجين نكلم السيرفر؟ لو التوكن اتغير، أو عمره ما اتسجل، أو آخر تسجيل أقدم من يوم */
export function needsServerSync(token: string, storedToken: string | null, syncedAt: string | null, now: number): boolean {
  if (token !== storedToken) return true;
  const at = Number(syncedAt);
  if (!syncedAt || !Number.isFinite(at)) return true;
  return now - at >= PUSH_RESYNC_MS || now < at;
}

/** "إخفاء" للبانر بيشتغل 3 أيام */
export const BANNER_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

export function bannerSnoozed(stored: string | null, now: number): boolean {
  if (!stored) return false;
  const at = Number(stored);
  return Number.isFinite(at) && now - at < BANNER_SNOOZE_MS && now >= at;
}
