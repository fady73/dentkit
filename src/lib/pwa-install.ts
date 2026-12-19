// تثبيت DentKit كتطبيق (PWA). للمتصفح بس.
// Chrome و Edge (أندرويد والكمبيوتر) بيبعتوا حدث beforeinstallprompt مرة واحدة بدري، فبنمسكه من أول الصفحة
// (PwaRegister في الـ layout) ونحفظه هنا لحد ما المستخدم يضغط "نزّل التطبيق".
// الآيفون مفيهوش الحدث ده: التثبيت من Safari ← مشاركة ← «إضافة إلى الشاشة الرئيسية».

export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** إزاي الجهاز ده يقدر يثبّت التطبيق */
export type InstallMode =
  | "installed" // التطبيق مفتوح من الأيقونة بالفعل
  | "prompt" // المتصفح جاهز يعرض نافذة التثبيت
  | "ios-safari" // آيفون في Safari: خطوات المشاركة
  | "ios-other" // آيفون في متصفح تاني: لازم يفتح Safari الأول
  | "manual"; // متصفح ما بعتش الحدث (أو لسه): خطوات من قايمة المتصفح

export type InstallEnv = {
  standalone: boolean;
  hasPrompt: boolean;
  userAgent: string;
};

export function isIos(userAgent: string): boolean {
  return /iphone|ipad|ipod/i.test(userAgent);
}

/** على الآيفون كل المتصفحات غير Safari (Chrome و Firefox وغيرهم) بتتعرف بعلامة في الـ user agent */
export function isIosSafari(userAgent: string): boolean {
  return isIos(userAgent) && /safari/i.test(userAgent) && !/crios|fxios|edgios|opios|gsa\/|fban|fbav|instagram/i.test(userAgent);
}

export function installMode(env: InstallEnv): InstallMode {
  if (env.standalone) return "installed";
  if (env.hasPrompt) return "prompt";
  if (isIos(env.userAgent)) return isIosSafari(env.userAgent) ? "ios-safari" : "ios-other";
  return "manual";
}

/** خطوات التثبيت اليدوي حسب الجهاز */
export const INSTALL_STEPS: Record<Exclude<InstallMode, "installed" | "prompt">, string[]> = {
  "ios-safari": [
    "اضغط زرار المشاركة (المربع اللي طالع منه سهم) تحت في Safari.",
    "انزل واختار «إضافة إلى الشاشة الرئيسية».",
    "اضغط «إضافة»، وافتح DentKit بعد كده من الأيقونة اللي ظهرت.",
  ],
  "ios-other": [
    "على الآيفون التثبيت بيشتغل من Safari بس.",
    "انسخ رابط الموقع وافتحه في Safari.",
    "من Safari: زرار المشاركة ← «إضافة إلى الشاشة الرئيسية» ← «إضافة».",
  ],
  manual: [
    "على أندرويد: افتح الموقع في Chrome ← النقط التلاتة فوق ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».",
    "على الكمبيوتر: في Chrome أو Edge اضغط أيقونة التثبيت في آخر شريط العنوان، أو القايمة ← «تثبيت DentKit».",
    "بعد التثبيت هتلاقي DentKit في الشاشة الرئيسية أو قايمة البرامج، ويفتح في شباك لوحده.",
  ],
};

// ===== الحالة المشتركة (بين PwaRegister وزراير التثبيت) =====

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setDeferredPrompt(event: InstallPromptEvent | null) {
  deferred = event;
  emit();
}

export function markInstalled() {
  installed = true;
  deferred = null;
  emit();
}

export function hasDeferredPrompt(): boolean {
  return deferred !== null;
}

export function wasInstalled(): boolean {
  return installed;
}

/** بيعرض نافذة التثبيت بتاعة المتصفح. الحدث ينفع يتستخدم مرة واحدة بس */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const event = deferred;
  if (!event) return "unavailable";
  deferred = null;
  emit();
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === "accepted") markInstalled();
  return outcome;
}
