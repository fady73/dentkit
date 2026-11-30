import type { MetadataRoute } from "next";

// المانيفست عشان iPhone يقدر يضيف الموقع على الشاشة الرئيسية "Add to Home Screen".
// ملاحظة: start_url: الموقع بيحوّل المستخدم لصفحة الدخول لو مش مسجّل.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DentKit",
    short_name: "DentKit",
    display: "standalone",
    dir: "rtl",
    lang: "ar",
    background_color: "#f6f7f9",
    theme_color: "#0f6e6b",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
