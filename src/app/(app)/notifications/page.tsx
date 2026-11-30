import Link from "next/link";
import clsx from "clsx";
import { BellOff, CheckCheck } from "lucide-react";
import { Card, CardTitle, EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { NotificationIcon } from "@/components/notification-icon";
import { SubmitForm } from "@/components/submit-form";
import { StaffPushOptIn } from "@/components/staff-push-opt-in";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/session";
import {
  countUnread,
  loadHiddenKinds,
  loadNotificationPage,
  loadPrefs,
} from "@/lib/notifications-data";
import {
  DUE_ALERT_DAYS,
  DUE_ALERT_DAY_LABELS,
  DUE_ALERT_MAX_HOUR,
  DUE_ALERT_MIN_HOUR,
  PAGE_SIZE,
  groupByDay,
  hourLabel,
  kindsForRole,
  metaFor,
  prefFor,
  relativeTime,
  type DueAlertSettings,
} from "@/lib/notification-view";
import { markAllNotificationsRead, openNotification, saveDueAlertSettings, saveNotificationPrefs } from "./actions";

export const metadata = { title: "الإشعارات | DentKit" };

type Tab = "all" | "unread" | "settings";

function tabOf(value: string | undefined): Tab {
  return value === "unread" || value === "settings" ? value : "all";
}

const TABS: { id: Tab; label: string; href: string }[] = [
  { id: "all", label: "الكل", href: "/notifications" },
  { id: "unread", label: "غير المقروءة", href: "/notifications?tab=unread" },
  { id: "settings", label: "الإعدادات", href: "/notifications?tab=settings" },
];

const DEFAULT_DUE_ALERT: DueAlertSettings = { due_alert_enabled: true, due_alert_hour: 9, due_alert_days: [0, 1] };

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; before?: string }>;
}) {
  const ctx = await requireSession();
  const params = await searchParams;
  const tab = tabOf(params.tab);
  const supabase = await createClient();

  const prefs = await loadPrefs(supabase, ctx.userId);
  const hidden = await loadHiddenKinds(supabase, ctx.userId);
  const unread = await countUnread(supabase, ctx.userId, hidden);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="الإشعارات"
        subtitle="كل اللي بيحصل في المعمل ويخصّك، وتتحكم في اللي يوصلك على الموبايل واللي يظهر هنا."
        actions={
          tab !== "settings" && unread > 0 ? (
            <form action={markAllNotificationsRead}>
              <button type="submit" className={buttonClass("secondary", "sm")}>
                <CheckCheck size={15} />
                تعليم الكل كمقروء
              </button>
            </form>
          ) : null
        }
      />

      {/* التابات مربوطة بـ ?tab= في الرابط، فالرابط بيفتح التاب على طول ويتشارك */}
      <nav className="mb-5 flex gap-1 rounded-xl bg-h-f2f4f7 p-1" aria-label="أقسام الإشعارات">
        {TABS.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            scroll={false}
            aria-current={tab === item.id ? "page" : undefined}
            className={clsx(
              "flex h-9 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors",
              tab === item.id ? "bg-h-ffffff text-ink shadow-sm" : "text-muted hover:text-ink",
            )}
          >
            {item.label}
            {item.id === "unread" && unread > 0 ? (
              <span className="rounded-full bg-danger px-1.5 text-[11px] font-semibold leading-[18px] text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            ) : null}
          </Link>
        ))}
      </nav>

      {tab === "settings" ? (
        <SettingsTab role={ctx.role} labId={ctx.lab.id} prefs={prefs} />
      ) : (
        <ListTab userId={ctx.userId} hidden={hidden} unreadOnly={tab === "unread"} before={params.before ?? null} tab={tab} />
      )}
    </div>
  );
}

async function ListTab({
  userId,
  hidden,
  unreadOnly,
  before,
  tab,
}: {
  userId: string;
  hidden: string[];
  unreadOnly: boolean;
  before: string | null;
  tab: Tab;
}) {
  const supabase = await createClient();
  const page = await loadNotificationPage(supabase, userId, { hidden, limit: PAGE_SIZE, before, unreadOnly });

  if (page.error) {
    return (
      <Card>
        <EmptyState
          icon={BellOff}
          title="مقدرناش نحمّل الإشعارات"
          description="غالبًا تحديثات الإشعارات على الداتابيز لسه ما اتطبقتش. جرّب تاني بعد ما تتطبق."
        />
      </Card>
    );
  }

  if (page.items.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={BellOff}
          title={unreadOnly ? "مفيش إشعارات غير مقروءة" : before ? "مفيش إشعارات أقدم" : "مفيش إشعارات لسه"}
          description={before ? undefined : "أي حاجة جديدة بتخصّك هتظهر هنا، وهتوصلك على الموبايل لو فعّلت الإشعارات من تاب الإعدادات."}
          action={before ? { href: tab === "unread" ? "/notifications?tab=unread" : "/notifications", label: "ارجع لأحدث الإشعارات" } : undefined}
        />
      </Card>
    );
  }

  const groups = groupByDay(page.items);
  const last = page.items[page.items.length - 1];
  const olderHref = `/notifications?${tab === "unread" ? "tab=unread&" : ""}before=${encodeURIComponent(last.created_at)}`;

  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <section key={group.label}>
          <h2 className="mb-2 px-1 text-[13px] font-medium text-muted">{group.label}</h2>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line">
              {group.items.map((item) => (
                <li key={item.id}>
                  <form action={openNotification.bind(null, item.id)}>
                    <button
                      type="submit"
                      className={clsx(
                        "flex w-full items-start gap-3 px-4 py-3.5 text-start transition-colors hover:bg-h-f9fafb",
                        !item.read_at && "bg-h-e6f4f3/40",
                      )}
                    >
                      <NotificationIcon kind={item.kind} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-3">
                          <span className={clsx("text-[15px] leading-6", item.read_at ? "font-medium" : "font-semibold")}>{item.title}</span>
                          <span className="mt-0.5 shrink-0 text-xs text-h-98a2b3">{relativeTime(item.created_at)}</span>
                        </span>
                        {item.body ? <span className="mt-0.5 block text-sm leading-6 text-muted">{item.body}</span> : null}
                        <span className="mt-1.5 flex items-center gap-2 text-xs text-h-98a2b3">
                          {metaFor(item.kind).label}
                          {!item.read_at ? <span className="inline-flex items-center gap-1 text-brand"><span className="size-1.5 rounded-full bg-brand" />جديد</span> : null}
                        </span>
                      </span>
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ))}

      {page.hasMore ? (
        <div className="text-center">
          <Link href={olderHref} className={buttonClass("secondary")}>
            عرض الإشعارات الأقدم
          </Link>
        </div>
      ) : null}
    </div>
  );
}

async function SettingsTab({
  role,
  labId,
  prefs,
}: {
  role: "owner" | "technician";
  labId: string;
  prefs: { kind: string; push: boolean; in_app: boolean }[];
}) {
  const kinds = kindsForRole(role);

  let dueAlert = DEFAULT_DUE_ALERT;
  if (role === "owner") {
    const supabase = await createClient();
    const { data } = await supabase
      .from("notification_settings")
      .select("due_alert_enabled, due_alert_hour, due_alert_days")
      .eq("lab_id", labId)
      .maybeSingle();
    if (data) {
      dueAlert = {
        due_alert_enabled: data.due_alert_enabled ?? true,
        due_alert_hour: data.due_alert_hour ?? 9,
        due_alert_days: Array.isArray(data.due_alert_days) ? (data.due_alert_days as number[]) : [0, 1],
      };
    }
  }
  const hours = Array.from({ length: DUE_ALERT_MAX_HOUR - DUE_ALERT_MIN_HOUR + 1 }, (_, i) => DUE_ALERT_MIN_HOUR + i);

  return (
    <div className="space-y-6">
      <Card>
        <CardTitle>إشعارات الجهاز ده</CardTitle>
        <div className="px-5 py-4">
          <p className="mb-3 text-[13px] text-muted">
            فعّل الإشعارات على الموبايل أو الكمبيوتر اللي بتستخدمه، عشان توصلك حتى لو التطبيق مقفول. كل جهاز بتفعّله لوحده.
          </p>
          <StaffPushOptIn presentation="card" />
        </div>
      </Card>

      <Card>
        <CardTitle>إيه اللي يوصلك؟</CardTitle>
        <SubmitForm action={saveNotificationPrefs} submitLabel="حفظ الإعدادات" className="px-5 pb-5">
          <p className="py-3 text-[13px] text-muted">
            «على الجهاز» يعني إشعار على الموبايل أو الكمبيوتر، و«في التطبيق» يعني يظهر في الجرس وصفحة الإشعارات.
          </p>
          <div className="hidden grid-cols-[1fr_auto_auto] items-center gap-x-6 border-b border-line pb-2 text-xs font-medium text-muted sm:grid">
            <span />
            <span className="w-20 text-center">على الجهاز</span>
            <span className="w-20 text-center">في التطبيق</span>
          </div>
          <ul className="divide-y divide-line">
            {kinds.map((kind) => {
              const meta = metaFor(kind);
              const value = prefFor(prefs, kind);
              return (
                <li key={kind} className="grid grid-cols-2 items-center gap-x-6 gap-y-3 py-3.5 sm:grid-cols-[1fr_auto_auto]">
                  <div className="col-span-2 flex min-w-0 items-start gap-3 sm:col-span-1">
                    <NotificationIcon kind={kind} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{meta.label}</p>
                      <p className="text-[13px] leading-5 text-muted">{meta.description}</p>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-[13px] sm:w-20 sm:justify-center">
                    <input type="checkbox" name={`push:${kind}`} defaultChecked={value.push} className="size-4 accent-brand" />
                    <span className="sm:sr-only">على الجهاز</span>
                  </label>
                  <label className="flex items-center gap-2 text-[13px] sm:w-20 sm:justify-center">
                    <input type="checkbox" name={`app:${kind}`} defaultChecked={value.in_app} className="size-4 accent-brand" />
                    <span className="sm:sr-only">في التطبيق</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </SubmitForm>
      </Card>

      {role === "owner" ? (
        <Card>
          <CardTitle>تنبيه مواعيد التسليم اليومي</CardTitle>
          <SubmitForm action={saveDueAlertSettings} submitLabel="حفظ التنبيه" className="space-y-5 px-5 pb-5 pt-4">
            <p className="text-[13px] text-muted">
              ملخص واحد في اليوم لكل واحد من الفريق بالطلبات اللي ميعاد تسليمها قرّب أو فات. بيتبعت مرة واحدة في اليوم بعد الساعة اللي تحددها (بتوقيت القاهرة).
            </p>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="due_alert_enabled" defaultChecked={dueAlert.due_alert_enabled} className="size-4 accent-brand" />
              فعّل التنبيه اليومي
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-h-344054">ابعته بعد الساعة</span>
                <select
                  name="due_alert_hour"
                  defaultValue={dueAlert.due_alert_hour}
                  className="h-10 w-full rounded-lg border border-h-d0d5dd bg-h-ffffff px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                >
                  {hours.map((hour) => (
                    <option key={hour} value={hour}>
                      {hourLabel(hour)}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-h-344054">نبّهني بالطلبات اللي تسليمها</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {DUE_ALERT_DAYS.map((day) => (
                    <label key={day} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        name="due_alert_days"
                        value={day}
                        defaultChecked={dueAlert.due_alert_days.includes(day)}
                        className="size-4 accent-brand"
                      />
                      {DUE_ALERT_DAY_LABELS[day]}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          </SubmitForm>
        </Card>
      ) : null}
    </div>
  );
}
