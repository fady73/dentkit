// اسم الكوكي اللي بيقول إن صاحب المعمل قفل كارت "جهّز معملك"
export const ONBOARDING_COOKIE = "onboarding_skipped";

// الجولة الإرشادية: بتتحفظ في المتصفح إنها خلصت، وبتتعاد بـ ?tour=1 في أي صفحة
export const TOUR_DONE_KEY = "dentkit-tour-done";
export const TOUR_QUERY = "tour";
// علامة في الصفحة بتقول إن المعمل جديد (مفيش طلبات)، فالجولة تبدأ لوحدها أول مرة
export const NEW_LAB_MARKER = "data-onboarding-new";

/** اسم العنصر اللي الجولة بتشاور عليه: data-tour="nav:/doctors" مثلاً */
export function tourTarget(id: string): string {
  return `[data-tour="${id}"]`;
}

export type TourStep = {
  /** null = كارت في نص الشاشة من غير ما يشاور على حاجة */
  target: string | null;
  title: string;
  body: string;
};

export const TOUR_STEPS: readonly TourStep[] = [
  {
    target: null,
    title: "أهلاً بيك في DentKit 👋",
    body: "في دقيقة هنوريك البرنامج ماشي إزاي. الفكرة ببساطة: الدكتور يبعتلك شغل، إنت تسجّله كطلب، تتابعه لحد ما يتسلم، والحساب بيتحسب لوحده.",
  },
  {
    target: "nav:/doctors",
    title: "الدكاترة",
    body: "ابدأ من هنا. ضيف كل دكتور بتشتغل معاه. كل دكتور ليه أسعاره الخاصة، ولينك يتابع منه طلباته وحسابه ويبعتلك طلبات جديدة.",
  },
  {
    target: "nav:/orders/new",
    title: "طلب جديد",
    body: "كل شغلانة بتوصلك سجّلها هنا: الدكتور، اسم المريض، نوع الشغل، الأسنان، وميعاد التسليم. السعر بيتحسب من أسعار الدكتور.",
  },
  {
    target: "nav:/orders",
    title: "الطلبات",
    body: "هنا بتتابع كل طلب من الاستلام لحد التسليم، وتعرف المتأخر والمطلوب النهارده والجاهز.",
  },
  {
    target: "nav:/receivables",
    title: "الحسابات",
    body: "كل طلب بيتسلم بيتضاف على حساب الدكتور. هنا تعرف كل دكتور عليه كام وتسجّل اللي دفعه.",
  },
  {
    target: "nav:/settings",
    title: "الإعدادات والفريق",
    body: "بيانات المعمل، أنواع الشغل، وتضيف الفنيين اللي شغالين معاك عشان كل واحد يدخل بحسابه.",
  },
  {
    target: "search",
    title: "البحث السريع",
    body: "دوّر على أي طلب أو دكتور أو مريض من هنا في أي وقت.",
  },
  {
    target: "nav:/help",
    title: "لو تهت في أي وقت",
    body: "صفحة «إزاي أبدأ» فيها شرح كل حاجة خطوة بخطوة، ومنها تقدر تعيد الجولة دي.",
  },
  {
    target: null,
    title: "يلا نبدأ 🚀",
    body: "أول خطوة: ضيف أول دكتور بتشتغل معاه. بعدها حدد أسعاره وسجّل أول طلب.",
  },
];

export type SetupCounts = { doctors: number; prices: number; orders: number };

export type SetupStep = {
  title: string;
  why: string;
  done: boolean;
  href: string;
  action: string;
};

/** خطوات "جهّز معملك": كل خطوة معاها هي ليه مهمة، والخطوة الجاية بس هي اللي زرارها أساسي */
export function setupSteps(counts: SetupCounts, firstDoctorId: string | null): SetupStep[] {
  return [
    {
      title: "أضف أول دكتور",
      why: "كل طلب لازم يبقى تبع دكتور. الاسم والموبايل كفاية للبداية.",
      done: counts.doctors > 0,
      href: "/doctors/new",
      action: "إضافة دكتور",
    },
    {
      title: "حدّد أسعارك",
      why: "سعر كل نوع شغل للدكتور ده، عشان الطلبات تتحسب لوحدها ويطلع حسابه مظبوط.",
      done: counts.prices > 0,
      href: firstDoctorId ? `/doctors/${firstDoctorId}?tab=prices` : "/settings",
      action: "الأسعار",
    },
    {
      title: "سجّل أول طلب",
      why: "أول شغلانة توصلك سجّلها، وتابعها من الاستلام للتسليم.",
      done: counts.orders > 0,
      href: "/orders/new",
      action: "طلب جديد",
    },
  ];
}
