import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import { NavigationProgress } from "@/components/navigation-progress";
import { PwaRegister } from "@/components/pwa-register";
import "./globals.css";

const plex = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://dentkit.app"),
  title: "DentKit",
  applicationName: "DentKit",
  // الآيفون: لما يتضاف للشاشة الرئيسية يفتح كتطبيق باسم DentKit
  appleWebApp: { capable: true, title: "DentKit", statusBarStyle: "default" },
  description: "إدارة معمل الأسنان: الطلبات والتسليم وحساب كل دكتور آخر الشهر",
  openGraph: {
    title: "DentKit",
    description: "إدارة معمل الأسنان: الطلبات والتسليم وحساب كل دكتور آخر الشهر",
    url: "https://dentkit.app",
  },
};

// لون شريط الحالة في الموبايل ولون شباك التطبيق بعد التثبيت (نفس theme_color في المانيفست)
export const viewport: Viewport = {
  themeColor: "#0f6e6b",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: إضافات المتصفح (مترجم، Grammarly، الوضع الداكن) بتضيف attributes على html/body قبل React
    <html lang="ar" dir="rtl" className={plex.variable} suppressHydrationWarning>
      <head>
        {/* الثيم الداكن: بيتطبق قبل الرسم عشان الصفحة متعملش وميض فاتح */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('dentkit-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}",
          }}
        />
      </head>
      <body className="font-sans antialiased" suppressHydrationWarning>
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
