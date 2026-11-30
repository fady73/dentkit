import { FIREBASE_CONFIG } from "@/lib/firebase-config";
import { buildServiceWorker } from "@/lib/fcm-sw";

// بيتحط في الموقع كله باسم /firebase-messaging-sw.js (لازم يفضل عام في proxy.ts)
export const dynamic = "force-static";

export function GET() {
  return new Response(buildServiceWorker(FIREBASE_CONFIG), {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      // الـ service worker لازم يتحدّث بسرعة لو الإعدادات اتغيّرت
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
