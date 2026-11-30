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

/** العنوان اللي بيظهر لما المتصفح يكون قافل الإشعارات (Notification.permission === "denied") */
export const DENIED_TITLE = "الإشعارات مقفولة من المتصفح";

// الخطوات بتختلف حسب الجهاز. المتصفح مش بيسمح بإعادة طلب الإذن بعد القفل، فالمستخدم لازم يغيّرها بنفسه.
export const DENIED_STEPS: Record<PushPlatform, string[]> = {
  ios: [
    "الإشعارات على الآيفون بتشتغل بس من أيقونة الموقع على الشاشة الرئيسية (iOS 16.4 أو أحدث). لو لسه ما ضفتهاش: افتح الموقع في Safari ← زرار المشاركة ← «إضافة إلى الشاشة الرئيسية»، وافتحه من الأيقونة.",
    "افتح «الإعدادات» في الآيفون ← «الإشعارات» ← اختار DentKit (اسم الأيقونة اللي ضفتها).",
    "فعّل «السماح بالإشعارات»، وارجع للتطبيق واضغط «عدّلت الإعدادات، تحقق».",
  ],
  android: [
    "في Chrome اضغط أيقونة الإعدادات (أو القفل) جنب عنوان الموقع فوق.",
    "اختار «الأذونات» أو «إعدادات الموقع» ← «الإشعارات» وخليها «سماح».",
    "لو مش لاقيها: النقط التلاتة ← «الإعدادات» ← «إعدادات الموقع» ← «الإشعارات» ← دوّر على الموقع وفعّله. ارجع واضغط «عدّلت الإعدادات، تحقق».",
  ],
  desktop: [
    "في Chrome أو Edge: اضغط أيقونة القفل (أو الإعدادات) جنب عنوان الموقع.",
    "غيّر «الإشعارات» لـ «سماح». لو مش ظاهرة، اختار «إعدادات الموقع» وغيّرها من هناك.",
    "حدّث الصفحة (F5) واضغط «عدّلت الإعدادات، تحقق». في Safari على الماك: Safari ← الإعدادات ← المواقع ← الإشعارات.",
  ],
};

/** المتصفح قافل الإشعارات للموقع ده؟ */
export function notificationsBlocked(): boolean {
  return typeof window !== "undefined" && "Notification" in window && Notification.permission === "denied";
}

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
