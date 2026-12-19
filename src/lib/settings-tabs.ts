import { Banknote, BellRing, Building2, Globe, HardDrive, KeyRound, Link2, Palette, Users, Wallet } from "lucide-react";

// تبويبات الإعدادات: الاسم والوصف. مشتركة بين صفحة الإعدادات وصفحة "إزاي أبدأ" عشان الشرح يفضل زي الصفحة.
export const SETTINGS_TABS = [
  { key: "lab", label: "بيانات المعمل", icon: Building2, description: "الاسم والعنوان والموبايل بتظهر على الفواتير وإذن التسليم" },
  {
    key: "work",
    label: "أنواع الشغل والأسعار",
    icon: Banknote,
    description: "التركيبات اللي بتظهر في الطلب، وطريقة حسابها، وسعرها الافتراضي",
  },
  {
    key: "payments",
    label: "طرق الدفع",
    icon: Wallet,
    description: "الطرق اللي الدكتور بيحوّل بيها وبيرفع إيصالها، وتفعيل أو قفل كل طريقة",
  },
  { key: "notifications", label: "الإشعارات", icon: BellRing, description: "تذكير الدكاترة بالفلوس المتأخرة" },
  { key: "drive", label: "جوجل درايف", icon: HardDrive, description: "ملفات الطلبات بتترفع على درايف المعمل" },
  { key: "cases", label: "رابط الحالات", icon: Link2, description: "الدكتور يفتح الرابط ويبعت الحالة بنفسه" },
  {
    key: "page",
    label: "صفحة المعمل",
    icon: Globe,
    description: "صفحة عامة باسم معملك: أي دكتور (حتى لو مش عندك) يشوف خدماتك ويبعتلك طلب من غير حساب",
  },
  { key: "team", label: "الفريق", icon: Users, description: "أضف فني بإيميل وباسورد، وغيّر باسورده أو أوقفه" },
  { key: "password", label: "كلمة المرور", icon: KeyRound, description: "غيّر باسورد حسابك بنفسك" },
  { key: "appearance", label: "المظهر", icon: Palette, description: "الوضع الفاتح أو الداكن على الجهاز ده" },
] as const;

export type SettingsTabKey = (typeof SETTINGS_TABS)[number]["key"];
