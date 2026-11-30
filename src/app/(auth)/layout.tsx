import { ArchDrawing, BrandMark } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen grid-cols-1 bg-h-ffffff lg:grid-cols-2">
      <main className="flex items-center justify-center px-5 py-10 sm:px-8 sm:py-12">
        <div className="w-full max-w-[400px]">
          <div className="mb-10">
            <BrandMark />
          </div>
          {children}
        </div>
      </main>

      <aside className="hidden flex-col items-center justify-center gap-10 bg-brand-dark px-12 text-white lg:flex">
        <ArchDrawing />
        <div className="text-center">
          <p className="text-2xl font-semibold leading-relaxed">كل طلب من الاستلام للتسليم</p>
          <p className="text-2xl font-semibold leading-relaxed">وحساب كل دكتور آخر الشهر</p>
        </div>
        <ul className="flex gap-8 text-[15px] text-[#c9d6d5]">
          {["متابعة الحالة", "فواتير شهرية", "تذكير واتساب"].map((item) => (
            <li key={item} className="flex items-center gap-2">
              <span className="size-1.5 rounded-full bg-accent" />
              {item}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
