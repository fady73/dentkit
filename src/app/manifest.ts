import type { MetadataRoute } from "next";
import { MANIFEST_ICONS } from "@/lib/app-icons";

// مانيفست التطبيق (PWA): بيخلي الموقع يتثبّت على الموبايل والكمبيوتر ويفتح في شباك لوحده من غير شريط المتصفح.
// start_url: /today، ولو المستخدم مش مسجّل الموقع بيحوّله لصفحة الدخول.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "DentKit: إدارة معمل الأسنان",
    short_name: "DentKit",
    description: "الطلبات والتسليم وحساب كل دكتور آخر الشهر",
    start_url: "/today",
    scope: "/",
    display: "standalone",
    dir: "rtl",
    lang: "ar",
    background_color: "#f6f7f9",
    theme_color: "#0f6e6b",
    categories: ["business", "medical", "productivity"],
    icons: [...MANIFEST_ICONS],
    shortcuts: [
      { name: "طلب جديد", short_name: "طلب جديد", url: "/orders/new", icons: [{ src: "/app-icon/192", sizes: "192x192" }] },
      { name: "الطلبات", short_name: "الطلبات", url: "/orders", icons: [{ src: "/app-icon/192", sizes: "192x192" }] },
      { name: "شغل النهارده", short_name: "النهارده", url: "/today", icons: [{ src: "/app-icon/192", sizes: "192x192" }] },
    ],
  };
}
