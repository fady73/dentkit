import { describe, expect, it } from "vitest";
import { ALL_KINDS, OWNER_ONLY_KINDS } from "@/lib/notify-templates";
import {
  KIND_META,
  groupByDay,
  hiddenKinds,
  hourLabel,
  isVisible,
  kindsForRole,
  metaFor,
  parseDueAlertForm,
  parsePrefsForm,
  prefFor,
  relativeTime,
  targetUrl,
  type NotificationItem,
} from "@/lib/notification-view";
import { safeHidden } from "@/lib/notifications-data";

describe("KIND_META", () => {
  it("بيغطي كل أنواع الإشعارات من غير نقص", () => {
    for (const kind of ALL_KINDS) {
      expect(KIND_META[kind].label.length).toBeGreaterThan(0);
      expect(KIND_META[kind].description.length).toBeGreaterThan(0);
    }
    expect(Object.keys(KIND_META).sort()).toEqual([...ALL_KINDS].sort());
  });

  it("نوع مجهول بيرجع بيانات افتراضية", () => {
    expect(metaFor("whatever").label).toBe("إشعار");
  });
});

describe("kindsForRole", () => {
  it("المالك بيشوف كل الأنواع", () => {
    expect([...kindsForRole("owner")].sort()).toEqual([...ALL_KINDS].sort());
  });

  it("الفني مبيشوفش أي نوع خاص بالمالك", () => {
    const kinds = kindsForRole("technician");
    for (const owner of OWNER_ONLY_KINDS) expect(kinds).not.toContain(owner);
    expect(kinds).toContain("order_assigned");
    expect(kinds).toContain("due_digest");
  });

  it("دور مجهول = أنواع الطاقم بس", () => {
    expect(kindsForRole(null)).toEqual(kindsForRole("technician"));
  });
});

describe("التفضيلات", () => {
  it("hiddenKinds بياخد اللي in_app فيه false", () => {
    const hidden = hiddenKinds([
      { kind: "tech_status", push: true, in_app: false },
      { kind: "new_order", push: false, in_app: true },
    ]);
    expect(hidden).toEqual(["tech_status"]);
    expect(isVisible("tech_status", hidden)).toBe(false);
    expect(isVisible("new_order", hidden)).toBe(true);
  });

  it("prefFor الافتراضي الاتنين مفتوحين", () => {
    expect(prefFor([], "new_order")).toEqual({ push: true, in_app: true });
    expect(prefFor([{ kind: "new_order", push: false, in_app: true }], "new_order")).toEqual({ push: false, in_app: true });
  });

  it("parsePrefsForm: خانة مش متعلّمة = مقفولة، والأنواع غير المسموحة للفني بتتتجاهل", () => {
    const form: Record<string, string> = { "push:new_order": "on", "app:new_order": "on", "push:tech_status": "on" };
    const get = (name: string) => form[name] ?? null;

    const tech = parsePrefsForm(get, "technician");
    expect(tech.map((c) => c.kind)).not.toContain("tech_status");
    expect(tech.find((c) => c.kind === "new_order")).toMatchObject({ push: true, in_app: true });
    expect(tech.find((c) => c.kind === "due_digest")).toMatchObject({ push: false, in_app: false });

    const owner = parsePrefsForm(get, "owner");
    expect(owner.find((c) => c.kind === "tech_status")).toMatchObject({ push: true, in_app: false });
    expect(owner).toHaveLength(ALL_KINDS.length);
  });
});

describe("parseDueAlertForm", () => {
  const run = (fields: Record<string, string>, days: string[]) =>
    parseDueAlertForm(
      (name) => fields[name] ?? null,
      () => days,
    );

  it("بيقبل إعدادات سليمة", () => {
    const result = run({ due_alert_enabled: "on", due_alert_hour: "9" }, ["1", "0", "1"]);
    expect(result).toEqual({ ok: true, value: { due_alert_enabled: true, due_alert_hour: 9, due_alert_days: [0, 1] } });
  });

  it("بيرفض ساعة برا 5 لـ 22", () => {
    expect(run({ due_alert_enabled: "on", due_alert_hour: "3" }, ["0"]).ok).toBe(false);
    expect(run({ due_alert_enabled: "on", due_alert_hour: "23" }, ["0"]).ok).toBe(false);
    expect(run({ due_alert_enabled: "on", due_alert_hour: "9.5" }, ["0"]).ok).toBe(false);
    expect(run({ due_alert_enabled: "on", due_alert_hour: "abc" }, ["0"]).ok).toBe(false);
  });

  it("بيتجاهل أيام غلط، وبيطلب يوم واحد على الأقل لو التنبيه شغال", () => {
    expect(run({ due_alert_enabled: "on", due_alert_hour: "9" }, ["7", "x"]).ok).toBe(false);
    const off = run({ due_alert_hour: "9" }, []);
    expect(off).toEqual({ ok: true, value: { due_alert_enabled: false, due_alert_hour: 9, due_alert_days: [0, 1] } });
  });
});

describe("hourLabel", () => {
  it("بيكتب الساعة بالمصري", () => {
    expect(hourLabel(9)).toBe("9 الصبح");
    expect(hourLabel(12)).toBe("12 الضهر");
    expect(hourLabel(15)).toBe("3 العصر");
    expect(hourLabel(20)).toBe("8 بالليل");
  });
});

describe("relativeTime", () => {
  const now = Date.parse("2026-11-30T12:00:00Z");
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it("دقايق وساعات وأيام", () => {
    expect(relativeTime(ago(10_000), now)).toBe("دلوقتي");
    expect(relativeTime(ago(60_000), now)).toBe("من دقيقة");
    expect(relativeTime(ago(2 * 60_000), now)).toBe("من دقيقتين");
    expect(relativeTime(ago(5 * 60_000), now)).toBe("من 5 دقايق");
    expect(relativeTime(ago(30 * 60_000), now)).toBe("من 30 دقيقة");
    expect(relativeTime(ago(3_600_000), now)).toBe("من ساعة");
    expect(relativeTime(ago(2 * 3_600_000), now)).toBe("من ساعتين");
    expect(relativeTime(ago(5 * 3_600_000), now)).toBe("من 5 ساعات");
    expect(relativeTime(ago(86_400_000), now)).toBe("امبارح");
    expect(relativeTime(ago(2 * 86_400_000), now)).toBe("من يومين");
    expect(relativeTime(ago(4 * 86_400_000), now)).toBe("من 4 أيام");
  });

  it("تاريخ غلط = نص فاضي، والمستقبل = دلوقتي", () => {
    expect(relativeTime("not-a-date", now)).toBe("");
    expect(relativeTime(new Date(now + 5000).toISOString(), now)).toBe("دلوقتي");
  });
});

describe("groupByDay", () => {
  const now = Date.parse("2026-11-30T12:00:00Z");
  const item = (id: string, iso: string): NotificationItem => ({
    id,
    kind: "new_order",
    title: id,
    body: null,
    url: null,
    read_at: null,
    created_at: iso,
  });

  it("بيقسّم لنهارده وامبارح وتاريخ ويحافظ على الترتيب", () => {
    const groups = groupByDay(
      [
        item("a", "2026-11-30T10:00:00Z"),
        item("b", "2026-11-30T08:00:00Z"),
        item("c", "2026-11-29T10:00:00Z"),
        item("d", "2026-11-20T10:00:00Z"),
      ],
      now,
    );
    expect(groups.map((g) => g.label).slice(0, 2)).toEqual(["النهارده", "امبارح"]);
    expect(groups).toHaveLength(3);
    expect(groups[0].items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(groups[2].items.map((i) => i.id)).toEqual(["d"]);
  });

  it("قايمة فاضية = مفيش مجموعات", () => {
    expect(groupByDay([], now)).toEqual([]);
  });
});

describe("targetUrl", () => {
  it("بيقبل الروابط الداخلية بس", () => {
    expect(targetUrl("/orders/123")).toBe("/orders/123");
    expect(targetUrl("/orders?status=requests")).toBe("/orders?status=requests");
    expect(targetUrl("//evil.com")).toBe("/notifications");
    expect(targetUrl("https://evil.com")).toBe("/notifications");
    expect(targetUrl("/\\evil")).toBe("/notifications");
    expect(targetUrl("/a b")).toBe("/notifications");
    expect(targetUrl(null)).toBe("/notifications");
    expect(targetUrl(undefined)).toBe("/notifications");
  });
});

describe("safeHidden", () => {
  it("بيسيب أسماء الأنواع المعروفة بس قبل ما تدخل في الفلتر", () => {
    expect(safeHidden(["tech_status", "x),(select", "new_order"])).toEqual(["tech_status", "new_order"]);
  });
});
