import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { LAB_PAGE_THEMES } from "@/lib/lab-page";
import { loadPublicLabPage } from "@/lib/lab-page-data";

export const alt = "صفحة المعمل على DentKit";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 300;

export function generateStaticParams() {
  return [];
}

async function loadFont(): Promise<ArrayBuffer | null> {
  try {
    const file = await readFile(path.join(process.cwd(), "src/assets/fonts/IBMPlexSansArabic-Bold.ttf"));
    return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
  } catch {
    return null;
  }
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = await loadPublicLabPage(slug.toLowerCase());
  const font = await loadFont();

  const theme = LAB_PAGE_THEMES[page?.theme ?? "teal"];
  const name = page?.name ?? "DentKit";
  const place = page ? [page.city, page.governorate].filter(Boolean).join(" · ") : "";
  const tagline = page?.tagline ?? (page ? "ابعت طلبك أونلاين من غير حساب" : "");

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          alignItems: "flex-end",
          backgroundImage: `linear-gradient(140deg, ${theme.from} 0%, ${theme.via} 60%, ${theme.to} 120%)`,
          color: "#ffffff",
          padding: 72,
          fontFamily: font ? "Plex" : "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 34, opacity: 0.8 }}>DentKit</div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 18, direction: "rtl", textAlign: "right" }}>
          <div style={{ display: "flex", fontSize: name.length > 28 ? 64 : 84, lineHeight: 1.2, fontWeight: 700 }}>{name}</div>
          {tagline ? <div style={{ display: "flex", fontSize: 40, opacity: 0.92 }}>{tagline.slice(0, 60)}</div> : null}
          {place ? <div style={{ display: "flex", fontSize: 32, opacity: 0.75 }}>{place}</div> : null}
        </div>
        <div style={{ display: "flex", fontSize: 30, opacity: 0.7 }}>dentkit.app/l/{slug}</div>
      </div>
    ),
    {
      ...size,
      fonts: font ? [{ name: "Plex", data: font, weight: 700, style: "normal" }] : undefined,
    },
  );
}
