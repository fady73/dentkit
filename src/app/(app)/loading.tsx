// بيظهر فوراً أثناء التنقل بين الصفحات (شريط تقدم + هيكل عظمي)
export default function Loading() {
  return (
    <div role="status" aria-label="جاري التحميل">
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-brand/10">
        <div className="h-full w-1/3 animate-[nav-progress_1.1s_ease-in-out_infinite] rounded-full bg-brand" />
      </div>

      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 w-48 animate-pulse rounded-md bg-h-e9edff" />
          <div className="h-4 w-72 animate-pulse rounded-md bg-h-e9edff/70" />
        </div>
        <div className="h-10 w-32 animate-pulse rounded-lg bg-h-e9edff" />
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-xl bg-h-ffffff shadow" />
        ))}
      </div>

      <div className="overflow-hidden rounded-xl bg-h-ffffff shadow">
        <div className="h-11 animate-pulse bg-h-f1f3ff" />
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex h-[52px] items-center gap-4 px-5">
            <div className="h-4 w-20 animate-pulse rounded bg-h-e9edff" />
            <div className="h-4 flex-1 animate-pulse rounded bg-h-e9edff/60" />
            <div className="h-4 w-24 animate-pulse rounded bg-h-e9edff" />
          </div>
        ))}
      </div>
    </div>
  );
}
