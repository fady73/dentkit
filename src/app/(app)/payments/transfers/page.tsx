import Link from "next/link";
import { Banknote, ChevronLeft, ChevronRight, Settings } from "lucide-react";
import { Banner, Card, EmptyState, PageHeader } from "@/components/ui";
import { requireOwner } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { loadDoctorBalances } from "@/lib/balances";
import { amountDue } from "@/lib/domain/balance";
import { cairoToday } from "@/lib/domain/dates";
import {
  CLAIM_STATUS_LABELS,
  TRANSFERS_PAGE_SIZE,
  filtersToQuery,
  parseTransferFilters,
  type ClaimStatus,
  type TransferFilters,
} from "@/lib/domain/payment-claims";
import { TransferFiltersForm } from "./filters";
import { StatusTabs, countLabel, type StatusTab } from "./status-tabs";
import { STATUS_STYLE, TransferRow, type ClaimRow } from "./transfer-row";

export const metadata = { title: "التحويلات | DentKit" };

type Summary = {
  confirmed_amount: number;
  confirmed_count: number;
  pending_amount: number;
  pending_count: number;
  rejected_amount: number;
  rejected_count: number;
};

function pageUrl(filters: TransferFilters, change: Partial<TransferFilters>): string {
  const query = filtersToQuery({ ...filters, ...change, page: 1 });
  const page = change.page ?? 1;
  const params = new URLSearchParams(query);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/payments/transfers?${text}` : "/payments/transfers";
}

export default async function TransfersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // المالك بس: الفني بيتحوّل، وكمان الـ RLS بترجّع للفني صفر صفوف
  await requireOwner();
  const today = cairoToday();
  const filters = parseTransferFilters(await searchParams, today);
  const supabase = await createClient();

  const [pageResult, summaryResult, doctorsResult, activeMethods] = await Promise.all([
    supabase.rpc("payment_claims_page", {
      p_status: filters.status,
      p_doctor: filters.doctor,
      p_method: filters.method,
      p_from: filters.from,
      p_to: filters.to,
      p_limit: TRANSFERS_PAGE_SIZE,
      p_offset: (filters.page - 1) * TRANSFERS_PAGE_SIZE,
    }),
    // الإجماليات بتتأثر بالدكتور والطريقة والفترة، ومش بالحالة (عشان المؤكد والمعلّق يظهروا مع بعض)
    supabase.rpc("payment_claims_summary", {
      p_doctor: filters.doctor,
      p_method: filters.method,
      p_from: filters.from,
      p_to: filters.to,
    }),
    supabase.from("doctors").select("id, name").order("name"),
    // مفيش طريقة دفع مفعّلة = الدكاترة مش هيشوفوا مكان يرفعوا فيه إيصال
    supabase.from("lab_payment_methods").select("kind", { count: "exact", head: true }).eq("is_active", true),
  ]);
  const noActiveMethod = !activeMethods.error && (activeMethods.count ?? 0) === 0;

  if (pageResult.error) {
    return (
      <div>
        <PageHeader title="التحويلات" subtitle="الإيصالات اللي الدكاترة بعتوها من روابطهم." />
        <Banner tone="warn">الصفحة محتاجة migration 038 في Supabase. شغّله وجرّب تاني.</Banner>
      </div>
    );
  }

  const rows = (pageResult.data ?? []) as ClaimRow[];
  const total = Number(rows[0]?.total_count ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / TRANSFERS_PAGE_SIZE));
  const summaryRow = (Array.isArray(summaryResult.data) ? summaryResult.data[0] : summaryResult.data) as Summary | null;
  const summary: Summary = {
    confirmed_amount: Number(summaryRow?.confirmed_amount ?? 0),
    confirmed_count: Number(summaryRow?.confirmed_count ?? 0),
    pending_amount: Number(summaryRow?.pending_amount ?? 0),
    pending_count: Number(summaryRow?.pending_count ?? 0),
    rejected_amount: Number(summaryRow?.rejected_amount ?? 0),
    rejected_count: Number(summaryRow?.rejected_count ?? 0),
  };
  const doctors = (doctorsResult.data ?? []) as { id: string; name: string }[];

  // روابط صور الإيصالات: دفعة واحدة للصفحة الحالية، مؤقتة (5 دقايق) والـ bucket خاص
  const proofUrls = new Map<string, string>();
  if (rows.length) {
    const { data: signed } = await supabase.storage
      .from("payment-proofs")
      .createSignedUrls(
        rows.map((row) => row.proof_path),
        300,
      );
    for (const item of signed ?? []) {
      if (item.path && item.signedUrl) proofUrls.set(item.path, item.signedUrl);
    }
  }

  // المستحق الحالي لدكاترة الإيصالات المعلّقة في الصفحة دي (للتنبيه لو المبلغ أكبر من المستحق)
  const pendingDoctorIds = [...new Set(rows.filter((row) => row.status === "pending").map((row) => row.doctor_id))];
  const balances = pendingDoctorIds.length ? await loadDoctorBalances(supabase, { doctorIds: pendingDoctorIds }) : new Map();

  const hasFilters = Boolean(filtersToQuery(filters));

  // شريط الحالات: "الكل" + الثلاث حالات. الضغط على حالة بيفلتر بيها، والضغط عليها تاني بيشيل الفلتر
  const statusTab = (status: ClaimStatus, amount: number, count: number): StatusTab => ({
    key: status,
    label: CLAIM_STATUS_LABELS[status],
    amount,
    count,
    href: pageUrl(filters, { status: filters.status === status ? null : status }),
    active: filters.status === status,
    bar: STATUS_STYLE[status].bar,
    dot: STATUS_STYLE[status].dot,
    pulse: status === "pending" && count > 0,
  });
  const tabs: StatusTab[] = [
    {
      key: "all",
      label: "الكل",
      amount: summary.pending_amount + summary.confirmed_amount + summary.rejected_amount,
      count: summary.pending_count + summary.confirmed_count + summary.rejected_count,
      href: pageUrl(filters, { status: null }),
      active: filters.status === null,
      bar: "bg-brand",
      dot: "bg-brand",
    },
    statusTab("pending", summary.pending_amount, summary.pending_count),
    statusTab("confirmed", summary.confirmed_amount, summary.confirmed_count),
    statusTab("rejected", summary.rejected_amount, summary.rejected_count),
  ];

  return (
    <div>
      <PageHeader
        title="التحويلات"
        subtitle="الإيصالات اللي الدكاترة بعتوها من روابطهم. التأكيد هو اللي بيسجّل الدفعة ويخصمها من رصيد الدكتور."
        actions={
          <Link
            href="/settings?tab=payments"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-h-ffffff px-4 text-sm font-medium text-ink transition-colors hover:border-brand/50 hover:text-brand"
          >
            <Settings size={16} />
            طرق الدفع
          </Link>
        }
      />

      {noActiveMethod ? (
        <div className="mb-4">
          <Banner tone="warn">
            الدكاترة مش هيقدروا يرفعوا إيصالات لحد ما تفعّل طريقة دفع.{" "}
            <Link href="/settings?tab=payments" className="font-semibold underline">
              فعّل طريقة دفع دلوقتي
            </Link>
          </Banner>
        </div>
      ) : null}

      <div className="space-y-3">
        <StatusTabs tabs={tabs} />
        <TransferFiltersForm filters={filters} doctors={doctors} />
      </div>

      {rows.length === 0 ? (
        <Card className="mt-5">
          <EmptyState
            icon={Banknote}
            title={hasFilters ? "مفيش تحويلات بالفلاتر دي" : "مفيش تحويلات لسه"}
            description={
              hasFilters
                ? "غيّر الفلاتر أو امسحها."
                : "لما دكتور يبعت إيصال تحويل من رابطه هيظهر هنا فورًا. اتأكد إنك مفعّل طرق الدفع من الإعدادات."
            }
            action={hasFilters ? { href: "/payments/transfers", label: "مسح الفلاتر" } : { href: "/settings?tab=payments", label: "طرق الدفع" }}
          />
        </Card>
      ) : (
        <>
          <div className="mb-2 mt-5 flex items-center justify-between gap-3 px-1 text-[13px]">
            <h2 className="font-semibold">
              {countLabel(total)}
              {filters.status ? <span className="font-medium text-muted"> · {CLAIM_STATUS_LABELS[filters.status]}</span> : null}
            </h2>
            <span className="text-[12px] text-muted">الأحدث الأول</span>
          </div>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-h-ffffff shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_rgba(16,24,40,0.04)]">
            {rows.map((row) => (
              <TransferRow
                key={row.id}
                row={row}
                proofUrl={proofUrls.get(row.proof_path) ?? null}
                today={today}
                due={amountDue(balances.get(row.doctor_id)?.balance ?? 0)}
              />
            ))}
          </ul>
        </>
      )}

      {pageCount > 1 ? (
        <nav className="no-print mt-6 flex items-center justify-between gap-3" aria-label="الصفحات">
          {filters.page > 1 ? (
            <Link
              href={pageUrl(filters, { page: filters.page - 1 })}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-h-ffffff px-4 text-sm font-medium hover:border-brand/50 hover:text-brand"
            >
              <ChevronRight size={16} />
              السابق
            </Link>
          ) : (
            <span />
          )}
          <span className="rounded-full bg-h-ffffff px-4 py-1.5 text-sm text-muted shadow-sm">
            صفحة {filters.page} من {pageCount}
          </span>
          {filters.page < pageCount ? (
            <Link
              href={pageUrl(filters, { page: filters.page + 1 })}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-h-ffffff px-4 text-sm font-medium hover:border-brand/50 hover:text-brand"
            >
              التالي
              <ChevronLeft size={16} />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
