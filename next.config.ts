import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // يسمح بفتح سيرفر التطوير من عنوان الشبكة المحلية (الموبايل أو جهاز تاني)
  allowedDevOrigins: ["192.168.1.48", "127.0.0.1"],
  // الأيقونات بتتقدّم على /icon.png و /apple-icon.png. المسارات القديمة من غير امتداد (مانيفست أو إشعار قديم
  // متخزّن على جهاز) كانت بترجع 404.
  async rewrites() {
    return [
      { source: "/icon", destination: "/icon.png" },
      { source: "/apple-icon", destination: "/apple-icon.png" },
    ];
  },
  experimental: {
    serverActions: {
      // ملفات المسح والصور ممكن تكون كبيرة
      bodySizeLimit: "20mb",
    },
  },
};

export default nextConfig;
