// مسارات أيقونات التطبيق. Next بيقدّم app/icon.png و app/apple-icon.png على /icon.png و /apple-icon.png
// (من غير الامتداد بيرجع 404، والمسارات القديمة متحوّلة في next.config.ts عشان أي مانيفست أو إشعار قديم).
export const APP_ICON = "/icon.png"; // 512x512
export const APPLE_ICON = "/apple-icon.png"; // 180x180 على خلفية بيضا
export const BADGE_ICON = "/badge"; // أيقونة شريط الإشعارات في أندرويد (route)

/** مقاسات أيقونات التطبيق المتولّدة على /app-icon/{size} (Chrome محتاج 192 و 512 عشان يعرض "تثبيت التطبيق") */
export const PWA_ICON_SIZES = [192, 512] as const;

export const MANIFEST_ICONS = [
  { src: "/app-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: APP_ICON, sizes: "512x512", type: "image/png", purpose: "any" },
  { src: APPLE_ICON, sizes: "180x180", type: "image/png", purpose: "any" },
  { src: "/app-icon/192", sizes: "192x192", type: "image/png", purpose: "maskable" },
  { src: "/app-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
] as const;
