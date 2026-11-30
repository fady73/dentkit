import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // يسمح بفتح سيرفر التطوير من عنوان الشبكة المحلية (الموبايل أو جهاز تاني)
  allowedDevOrigins: ["192.168.1.48", "127.0.0.1"],
  experimental: {
    serverActions: {
      // ملفات المسح والصور ممكن تكون كبيرة
      bodySizeLimit: "20mb",
    },
  },
};

export default nextConfig;
