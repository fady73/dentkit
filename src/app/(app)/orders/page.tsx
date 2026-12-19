import Link from "next/link";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, Globe } from "lucide-react";
import { OrdersTable, type OrderListRow } from "@/components/orders-table";
import { LabPagePendingStrip } from "@/components/lab-page-pending-strip";
import { LAB_PAGE_ORIGIN_LABEL } from "@/lib/lab-page-orders";
import { labPageOrderIds, listLabPageOrderIds, loadPendingReview } from "@/lib/lab-page-orders-server";
import { getLabAccess } from "@/lib/plan-access";
import { hasFeature } from "@/lib/plans";
import { loadOrderAllocations } from "@/lib/order-payments";
import { awaitingConfirmationIds } from "@/lib/doctor-link";
import { fillMissingDoctors, listDoctorDirectory } from "@/lib/doctor-directory";
import { OrdersFilters } from "@/components/orders-filters";
import { Banner, Card, EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { catalogNames, getCatalog } from "@/lib/queries";
import { totalOf } from "@/lib/domain/pricing";
import { cairoToday, isValidIsoDate } from "@/lib/domain/dates";
import { ORDER_STATUSES, STATUS_LABELS, isOrderStatus, seesMoney } from "@/lib/domain/status";
import { NOUNS, formatCount } from "@/lib/domain/arabic";
import { ORDER_COUNT_MEANING } from "@/lib/domain/order-counts";
import { countedOrders, getOrderCounts } from "@/lib/order-counts";
import { getPendingRequests } from "@/lib/layout-counts";

export const metadata = { title: "الطلبات | DentKit" };

const PAGE_SIZE = 25;

const FILTERS = [
  { key: "all", label: "الكل" },
  ...ORDER_STATUSES.map((status) => ({ key: status as string, label: STATUS_LABELS[status] })),
  { key: "late", label: "متأخر" },
  { key: "awaiting", label: "مستني تأكيدك" },
  { key: "cancelled", label: "ملغى" },
];

// السطر اللي تحت العنوان: الرقم ده بيعد إيه بالظبط
const FILTER_MEANING: Record<string, string> = {
  all: ORDER_COUNT_MEANING.total + "، ومن غير طلبات الدكاترة اللي لسه مستنية تأكيدك",
  late: ORDER_COUNT_MEANING.late,
  awaiting: "طلبات بعتها الدكاترة من لينكهم ولسه ما أكّدتهاش. مش بتتحسب في الأرقام لحد ما تتأكد",
  cancelled: "الطلبات الملغية. مش بتتحسب في أي رقم تاني",
};

type Params = { status?: string; q?: string; from?: string; to?: string; page?: string; mine?: string; assignee?: string; perm?: string };

function href(params: Params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value && !(key === "status" && value === "all") && !(key === "page" && value === "1")) {
      search.set(key, value);
    }
  }
  const qs = search.toString();
  return qs ? `/orders?${qs}` : "/orders";
}

function pageNumbers(page: number, total: number): (number | "gap")[] {
  const wanted = new Set([1, total, page - 1, page, page + 1]);
  const sorted = [...wanted].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const result: (number | "gap")[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) result.push("gap");
    result.push(n);
  });
  return result;
}

function pageButton(active: boolean) {
  return clsx(
    "flex size-8 items-center justify-center rounded-lg text-sm",
    active ? "bg-brand font-semibold text-white" : "text-ink hover:bg-h-f2f4f7",
  );
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const ctx = await requireSession();
  const params = await searchParams;
  const supabase = await createClient();
  const isOwner = seesMoney(ctx.role);
  const today = cairoToday();

  const q = (params.q ?? "").replace(/[,()%*\\]/g, " ").trim();
  const from = params.from && isValidIsoDate(params.from) ? params.from : "";
  const to = params.to && isValidIsoDate(params.to) ? params.to : "";
  const page = Math.max(1, Number(params.page) || 1);
  // "طلباتي": الطلبات المتسندة للمستخدم الحالي (محتاج migration 047)
  const mine = params.mine === "1";
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const assignee = params.assignee === "none" || UUID.test(params.assignee ?? "") ? (params.assignee as string) : "";
  let assigneeName: string | null = null;
  if (isOwner && assignee === "none") assigneeName = "مش متسندة لحد";
  else if (isOwner && assignee) {
    const { data: person } = await supabase.from("profiles").select("full_name").eq("id", assignee).maybeSingle();
    assigneeName = (person as { full_name?: string } | null)?.full_name ?? "فني";
  }

  // طلبات صفحة المعمل بتنزل أوردرات عادية لوحدها. فلتر "من صفحة المعمل" بيعرضها، واللي ما نزلش (حد الباقة مثلًا)
  // بيظهر في شريط "محتاجة مراجعة" فوق القايمة.
  const access = await getLabAccess(ctx.lab.id);
  const requestsOn = hasFeature(access, "lab_public_page");
  const status = params.status === "requests" && !requestsOn ? "all" : (params.status ?? "all");
  const requestsView = status === "requests";
  const defaultView = status === "all" && page === 1 && !q && !from && !to;
  const pendingReview =
    requestsOn && (requestsView || defaultView) ? await loadPendingReview(ctx.lab.id, ctx.role) : { items: [], total: 0 };
  const pendingStrip = (
    <LabPagePendingStrip items={pendingReview.items} total={pendingReview.total} canManage={isOwner} />
  );
  // نفس عداد خانة "طلبات الصفحة" في السايدبار: الطلبات اللي محتاجة مراجعة
  const pendingRequests = requestsOn ? await getPendingRequests(ctx.lab.id, ctx.role) : 0;
  const filters = [
    ...FILTERS,
    ...(requestsOn
      ? [{ key: "requests", label: pendingRequests ? `${LAB_PAGE_ORIGIN_LABEL} (${pendingRequests} معلّق)` : LAB_PAGE_ORIGIN_LABEL }]
      : []),
  ];
  const filtersCard = (base: Params) => (
    <Card className="mb-6 space-y-4 border-transparent p-4">
      <div className="flex flex-wrap gap-2">
        {filters.map((filter) => (
          <Link
            key={filter.key}
            href={href({ ...base, status: filter.key })}
            className={clsx(
              "rounded-full px-4 py-1.5 text-sm",
              status === filter.key
                ? "bg-brand text-white"
                : "bg-h-f2f4f7 text-h-475467 hover:bg-h-e4e7ec",
            )}
          >
            {filter.label}
          </Link>
        ))}
        {requestsView ? null : (
          <Link
            href={href({ ...base, mine: mine ? "" : "1" })}
            aria-pressed={mine}
            className={clsx(
              "rounded-full border px-4 py-1.5 text-sm",
              mine ? "border-brand bg-brand text-white" : "border-line bg-white text-h-475467 hover:bg-h-e4e7ec",
            )}
          >
            طلباتي
          </Link>
        )}
      </div>

      {requestsView ? null : <OrdersFilters status={status} q={q} from={from} to={to} mine={mine} />}
    </Card>
  );
  const newOrderButton = ctx.perms.createOrders ? (
    <Link href="/orders/new" className={buttonClass("primary")}>
      طلب جديد
    </Link>
  ) : null;

  // فتح فلتر صفحة المعمل = إشعارات طلبات الصفحة اتشافت (كل مستخدم إشعاراته، بالـ RLS)
  if (requestsView) {
    const { error } = await supabase
      .from("lab_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("kind", "doctor_order")
      .eq("user_id", ctx.userId)
      .is("read_at", null);
    if (error && error.code !== "42P01") console.error("[orders] mark lab-page orders read", error.message);
  }

  const columns = `id, number, doctor_id, patient_name, procedure_code, teeth, shade, created_at, due_date, delivered_on, status, cancelled_at${
    isOwner ? ", order_pricing(total_price)" : ""
  }, doctor:doctors(name)`;

  // فلتر صفحة المعمل: الصفحة من order_requests (الأحدث الأول) وبعدين الأوردرات نفسها
  const labPagePage = requestsView ? await listLabPageOrderIds(ctx.lab.id, ctx.role, page, PAGE_SIZE) : null;

  let query = supabase.from("orders").select(columns, { count: "exact" }).order("created_at", { ascending: false });
  if (labPagePage) query = query.in("id", labPagePage.ids.length ? labPagePage.ids : ["00000000-0000-0000-0000-000000000000"]);
  else query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  // فلتر صفحة المعمل بيعرض كل اللي جه من الصفحة (حتى الملغي) ومن غير بحث أو تواريخ
  if (!requestsView) {
    // نفس قاعدة العد بتاعة نظرة عامة (lib/order-counts)
    if (isOrderStatus(status)) query = countedOrders(query).eq("status", status);
    else if (status === "late") query = countedOrders(query).neq("status", "delivered").lt("due_date", today);
    else if (status === "awaiting") query = query.is("cancelled_at", null).is("confirmed_at", null);
    else if (status === "cancelled") query = query.not("cancelled_at", "is", null);
    else query = countedOrders(query);

    if (from) query = query.gte("due_date", from);
    if (to) query = query.lte("due_date", to);
    if (mine) query = query.eq("assigned_to", ctx.userId);
    // من صفحة "شغل الفريق": طلبات فني معيّن، أو اللي مش متسندة لحد
    if (isOwner && assignee === "none") query = query.is("assigned_to", null);
    else if (isOwner && assignee) query = query.eq("assigned_to", assignee);
  }

  if (q && !requestsView) {
    const conditions = [`patient_name.ilike.%${q}%`];
    const digits = q.replace(/^a-?/i, "");
    if (/^\d+$/.test(digits)) conditions.push(`number.eq.${Number(digits)}`);
    const matchingDoctors = await listDoctorDirectory(supabase, q);
    if (matchingDoctors.length) conditions.push(`doctor_id.in.(${matchingDoctors.map((d) => d.id).join(",")})`);
    query = query.or(conditions.join(","));
  }

  const [{ data, count, error: listError }, catalog, counts] = await Promise.all([query, getCatalog(), getOrderCounts()]);
  if (listError && mine) console.error("[orders] mine filter", listError.message);
  // الفني الـ embed بتاع الدكتور بيرجع null، فبنكمّل الاسم من doctors_directory
  const fetched = await fillMissingDoctors(
    supabase,
    (data ?? []) as unknown as (OrderListRow & { doctor_id: string; order_pricing?: unknown })[],
  );
  const baseRows = fetched.map(({ order_pricing, ...row }) => ({ ...row, price: totalOf(order_pricing) }));
  // المدفوع على كل طلب (للمالك بس)
  const allocations = isOwner ? await loadOrderAllocations(supabase, baseRows.map((row) => row.doctor_id)) : {};
  const [awaiting, fromLabPage] = await Promise.all([
    awaitingConfirmationIds(supabase, baseRows.map((row) => row.id)),
    requestsView
      ? Promise.resolve(new Set(baseRows.map((row) => row.id)))
      : labPageOrderIds(ctx.lab.id, ctx.role, baseRows.map((row) => row.id)),
  ]);
  const rows: OrderListRow[] = baseRows.map((row) => ({
      ...row,
      paid: allocations[row.id]?.paid ?? 0,
      awaiting_lab: awaiting.has(row.id),
      from_lab_page: fromLabPage.has(row.id),
    }));
  const total = labPagePage ? labPagePage.total : (count ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const base: Params = requestsView ? { status } : { status, q, from, to, mine: mine ? "1" : "", assignee };
  const exportParams = new URLSearchParams();
  if (status !== "all") exportParams.set("status", status);
  if (from) exportParams.set("from", from);
  if (to) exportParams.set("to", to);
  const exportQs = exportParams.toString();
  const exportHref = `/api/orders/export${exportQs ? `?${exportQs}` : ""}`;
  const rangeStart = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const rangeEnd = Math.min(page * PAGE_SIZE, total);

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            الطلبات
            <span className="rounded-full bg-h-e6f4f3 px-2.5 py-0.5 text-[13px] font-medium text-brand">
              {formatCount(total, NOUNS.order)}
            </span>
          </span>
        }
        actions={
          <>
            {requestsView && isOwner ? (
              <Link href="/settings?tab=page" className={buttonClass("secondary")}>
                <Globe size={16} />
                صفحة المعمل
              </Link>
            ) : null}
            {requestsView ? null : (
              <a href={exportHref} className={buttonClass("secondary")}>
                تصدير CSV
              </a>
            )}
            {newOrderButton}
          </>
        }
      />

      {params.perm === "create" ? (
        <Banner tone="warn">صاحب المعمل مش مدّيك صلاحية تسجيل طلبات جديدة.</Banner>
      ) : null}
      {!ctx.perms.allOrders ? (
        <Banner tone="ok">بتشوف الطلبات المسندة لك بس. لو محتاج تشوف طلب تاني كلّم صاحب المعمل.</Banner>
      ) : null}
      {assigneeName !== null ? (
        <Banner tone="ok">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>بتشوف طلبات: {assigneeName}</span>
            <Link href="/orders" className="font-semibold underline">
              كل الطلبات
            </Link>
          </span>
        </Banner>
      ) : null}
      {pendingStrip}

      {filtersCard(base)}
      {!requestsView && !q && !from && !to && !mine && FILTER_MEANING[status] ? (
        <p className="-mt-3 mb-4 text-[13px] text-muted">
          {FILTER_MEANING[status]}.
          {status === "all" && counts.awaitingConfirmation ? (
            <>
              {" "}
              <Link href="/orders?status=awaiting" className="font-medium text-warn hover:underline">
                {formatCount(counts.awaitingConfirmation, NOUNS.order)} مستني تأكيدك
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      {requestsView ? (
        <p className="-mt-3 mb-4 text-[13px] text-muted">
          الطلبات اللي الدكاترة بعتوها من صفحة المعمل. كل طلب بينزل أوردر هنا على طول وبيتحسب من حد الباقة.
        </p>
      ) : null}

      <Card className="overflow-hidden border-transparent">
        {rows.length ? (
          <OrdersTable rows={rows} names={catalogNames(catalog)} showPrice={isOwner} today={today} />
        ) : (
          <EmptyState
            title="مفيش طلبات في العرض ده."
            action={ctx.perms.createOrders ? { href: "/orders/new", label: "طلب جديد" } : undefined}
          />
        )}

      {total > 0 ? (
        <div className="flex flex-col items-center justify-between gap-3 bg-h-f1f3ff/50 px-4 py-3 text-[13px] text-muted sm:flex-row">
          <span>
            عرض {rangeStart} إلى {rangeEnd} من أصل {formatCount(total, NOUNS.order)}
          </span>
          {totalPages > 1 ? (
            <div className="flex items-center gap-1.5">
              {page > 1 ? (
                <Link
                  href={href({ ...base, page: String(page - 1) })}
                  aria-label="السابقة"
                  className={pageButton(false)}
                >
                  <ChevronRight size={16} />
                </Link>
              ) : null}
              {pageNumbers(page, totalPages).map((item, index) =>
                item === "gap" ? (
                  <span key={`gap-${index}`} className="px-1">
                    …
                  </span>
                ) : (
                  <Link
                    key={item}
                    href={href({ ...base, page: String(item) })}
                    aria-current={item === page ? "page" : undefined}
                    className={pageButton(item === page)}
                  >
                    {item}
                  </Link>
                ),
              )}
              {page < totalPages ? (
                <Link
                  href={href({ ...base, page: String(page + 1) })}
                  aria-label="التالية"
                  className={pageButton(false)}
                >
                  <ChevronLeft size={16} />
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      </Card>
    </>
  );
}
