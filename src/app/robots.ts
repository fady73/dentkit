import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/l/"],
        disallow: ["/admin", "/api/", "/d/", "/track/", "/send/", "/portal/", "/settings", "/requests"],
      },
    ],
    sitemap: "https://dentkit.app/sitemap.xml",
  };
}
