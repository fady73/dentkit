import Link from "next/link";
import { notFound } from "next/navigation";
import { formatBalance } from "@/lib/domain/balance";
import { formatEGP } from "@/lib/domain/billing";
import { loadDoctorSummary, resolveDoctorLink } from "@/lib/doctor-link";
import { hasFeature } from "@/lib/plans";

export default async function DoctorHomePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const doctor = await resolveDoctorLink(token);
  if (!doctor) notFound();
  const summary = await loadDoctorSummary(doctor.doctorId);
  const view = formatBalance(summary.balance, "doctor");
  const hasOpenOrders = summary.inProgress + summary.ready > 0;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 md:gap-6">
      <section className="rounded-3xl bg-brand p-5 text-white shadow-lg shadow-brand/15 md:p-8">
        <p className="text-sm text-white/80">
          {view.kind === "owes" ? "المبلغ المستحق" : view.kind === "credit" ? "ليك رصيد عند المعمل" : "حسابك"}
        </p>
        <p className="mt-1 text-3xl font-semibold tracking-tight md:text-4xl">
          {view.kind === "settled" ? (hasOpenOrders ? "مفيش مستحق حاليًا" : view.label) : formatEGP(view.amount)}
        </p>
        <p className="mt-1 text-sm text-white/80">
          {view.kind === "owes"
            ? "على الحساب"
            : view.kind === "credit"
              ? "بيتخصم من الطلبات الجاية"
              : hasOpenOrders
                ? "الطلبات المفتوحة لسه ما دخلتش الحساب"
                : "مفيش مبلغ مستحق"}
        </p>
      </section>

      <div className="grid grid-cols-2 gap-3 md:gap-4">
        <Link href={`/d/${token}/orders`} className="rounded-2xl border border-line/70 bg-h-ffffff p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md md:p-5">
          <p className="text-xs text-muted">تحت التنفيذ</p>
          <p className="mt-1 text-2xl font-semibold">{summary.inProgress}</p>
        </Link>
        <Link href={`/d/${token}/orders`} className="rounded-2xl border border-ok/15 bg-h-ffffff p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md md:p-5">
          <p className="text-xs text-muted">جاهزة للاستلام</p>
          <p className="mt-1 text-2xl font-semibold text-ok">{summary.ready}</p>
        </Link>
      </div>

      {hasFeature(doctor.access, "doctor_intake") ? (
        <Link
          href={`/d/${token}/new`}
          className="flex h-12 items-center justify-center rounded-2xl bg-ink px-5 text-base font-semibold text-white shadow-lg shadow-ink/10 transition hover:bg-brand-dark md:self-start"
        >
          + طلب جديد
        </Link>
      ) : null}
    </div>
  );
}
