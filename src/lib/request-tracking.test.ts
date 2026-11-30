import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MY_REQUESTS_MAX,
  ORDER_NUMBER_LABEL,
  addSavedRequest,
  isOrderTrackToken,
  isRequestTrackToken,
  labContactText,
  labRequestTrackPath,
  labRequestTrackUrl,
  myRequestsKey,
  orderNumberText,
  orderTrackPath,
  orderTrackUrl,
  parseRequestTracking,
  parseSavedRequests,
  requestStateFrom,
  requestTrackPath,
  requestTrackUrl,
  resolveRequestTrack,
  savedRequestHref,
  submitTrackLink,
  trackShareText,
} from "./request-tracking";

const TOKEN = "a".repeat(32) + "0123456789abcdef".repeat(2);
const ORDER_TOKEN = "b1c2d3e4".repeat(8);
const REF = "975310";
const root = process.cwd();
const migrationFile = readdirSync(join(root, "supabase/migrations")).find((name) => name.endsWith("_request_tracking.sql"));
const migration = migrationFile ? readFileSync(join(root, "supabase/migrations", migrationFile), "utf8") : "";

function rpcResponse(overrides: Record<string, unknown> = {}) {
  return {
    status: "pending_review",
    ref: REF,
    doctor_name: "د. أحمد",
    services: ["زيركون", "فينير"],
    teeth: ["11", "21"],
    shade: "A2",
    due_date: "2026-12-10",
    notes: "ملاحظة",
    files_count: 2,
    created_at: "2026-11-30T10:00:00Z",
    reviewed_at: null,
    expires_at: "2026-12-30T10:00:00Z",
    reject_reason: null,
    lab: { name: "معمل النور", theme: "rose", logo_path: null, whatsapp: "01011112222", phone: null, slug: "nour-lab" },
    order: null,
    ...overrides,
  };
}

describe("توكن المتابعة", () => {
  it("بيقبل 64 حرف hex صغير بس", () => {
    expect(isRequestTrackToken(TOKEN)).toBe(true);
    expect(isRequestTrackToken(TOKEN.toUpperCase())).toBe(false);
    expect(isRequestTrackToken(TOKEN.slice(1))).toBe(false);
    expect(isRequestTrackToken(`${TOKEN}0`)).toBe(false);
    expect(isRequestTrackToken("123456")).toBe(false);
    expect(isRequestTrackToken(`${"g".repeat(64)}`)).toBe(false);
    expect(isRequestTrackToken(`../${TOKEN.slice(3)}`)).toBe(false);
    expect(isRequestTrackToken(null)).toBe(false);
    expect(isRequestTrackToken(42)).toBe(false);
  });

  it("الرابط بيتبني من الـ origin والتوكن بس", () => {
    expect(requestTrackPath(TOKEN)).toBe(`/track/r/${TOKEN}`);
    expect(requestTrackUrl("https://dentkit.app", TOKEN)).toBe(`https://dentkit.app/track/r/${TOKEN}`);
    expect(requestTrackUrl("http://localhost:3000///", TOKEN)).toBe(`http://localhost:3000/track/r/${TOKEN}`);
  });

  it("رابط صفحة المعمل بيرجع المتابعة لنفس صفحة المعمل", () => {
    expect(labRequestTrackPath("nour-lab", TOKEN)).toBe(`/l/nour-lab/track/${TOKEN}`);
    expect(labRequestTrackUrl("https://dentkit.app/", "nour-lab", TOKEN)).toBe(
      `https://dentkit.app/l/nour-lab/track/${TOKEN}`,
    );
  });

  it("متابعة الأوردر: /track/[order_token]", () => {
    expect(isOrderTrackToken(ORDER_TOKEN)).toBe(true);
    expect(isOrderTrackToken(TOKEN)).toBe(true);
    expect(isOrderTrackToken("short")).toBe(false);
    expect(isOrderTrackToken(`../${ORDER_TOKEN}`)).toBe(false);
    expect(isOrderTrackToken(null)).toBe(false);
    expect(orderTrackPath(ORDER_TOKEN)).toBe(`/track/${ORDER_TOKEN}`);
    expect(orderTrackUrl("https://dentkit.app/", ORDER_TOKEN)).toBe(`https://dentkit.app/track/${ORDER_TOKEN}`);
  });

  it("لينك ما بعد الإرسال: الأوردر لو نزل، ورابط الطلب (اللي بيحوّل) لو لسه", () => {
    expect(submitTrackLink("https://dentkit.app", "nour-lab", { requestToken: TOKEN, orderToken: ORDER_TOKEN })).toEqual({
      url: `https://dentkit.app/track/${ORDER_TOKEN}`,
      path: `/track/${ORDER_TOKEN}`,
      pending: false,
    });
    expect(submitTrackLink("https://dentkit.app/", "nour-lab", { requestToken: TOKEN, orderToken: null })).toEqual({
      url: `https://dentkit.app/l/nour-lab/track/${TOKEN}`,
      path: `/l/nour-lab/track/${TOKEN}`,
      pending: true,
    });
    expect(submitTrackLink("https://dentkit.app", "nour-lab", { requestToken: "bad", orderToken: "bad" })).toBe(null);
  });
});

describe("رقم واحد بس: رقم الطلب", () => {
  it("نفس كلمة /orders وصفحات الدكتور ونفس الشكل A-123", () => {
    expect(ORDER_NUMBER_LABEL).toBe("رقم الطلب");
    expect(orderNumberText(42)).toBe("A-42");
    for (const bad of [0, -1, 1.5, null, undefined, "42", Number.NaN]) expect(orderNumberText(bad)).toBe(null);
  });

  it("رسالة المشاركة فيها اسم المعمل ورقم الطلب ولينك متابعة الأوردر", () => {
    const url = orderTrackUrl("https://dentkit.app", ORDER_TOKEN);
    const text = trackShareText({ labName: "معمل النور", orderNumber: 42, url });
    expect(text).toBe(`طلبي عند معمل النور (رقم الطلب A-42). أتابعه من هنا: ${url}`);
    expect(text).not.toContain("#");
    expect(trackShareText({ labName: "معمل النور", orderNumber: null, url })).toBe(`طلبي عند معمل النور. أتابعه من هنا: ${url}`);
  });

  it("رسالة الدكتور للمعمل على واتساب برقم الطلب بس", () => {
    expect(labContactText({ doctorName: " د. أحمد ", labName: "معمل النور", orderNumber: 42 })).toBe(
      "السلام عليكم، أنا د. أحمد، بعت طلب من صفحة معمل النور ورقم الطلب A-42",
    );
    expect(labContactText({ doctorName: "", labName: "معمل النور", orderNumber: null })).toBe("السلام عليكم، بعت طلب من صفحة معمل النور");
  });
});

describe("رابط الطلب القديم (توافق)", () => {
  const lab = { name: "معمل النور", theme: "rose" as const, logoUrl: null, whatsapp: null, phone: null, slug: "nour-lab" };

  it("حالة الطلب: نزل أوردر / لسه / اتقفل", () => {
    expect(requestStateFrom("accepted", true)).toBe("converted");
    expect(requestStateFrom("accepted", false)).toBe("closed");
    expect(requestStateFrom("pending_review", false)).toBe("pending");
    expect(requestStateFrom("rejected", false)).toBe("closed");
    expect(requestStateFrom("expired", false)).toBe("closed");
    expect(requestStateFrom("hacked", true)).toBe(null);
  });

  it("نزل أوردر = تحويل لمتابعة الأوردر (حتى من رابط صفحة المعمل)", () => {
    const lookup = { kind: "ok" as const, data: { state: "converted" as const, lab } };
    expect(resolveRequestTrack(lookup, ORDER_TOKEN)).toEqual({ kind: "redirect", path: `/track/${ORDER_TOKEN}` });
    expect(resolveRequestTrack(lookup, ORDER_TOKEN, "other-lab")).toEqual({ kind: "redirect", path: `/track/${ORDER_TOKEN}` });
    expect(resolveRequestTrack(lookup, null)).toEqual({ kind: "unavailable", reason: "error" });
    expect(resolveRequestTrack(lookup, "../x")).toEqual({ kind: "unavailable", reason: "error" });
  });

  it("لسه ما نزلش = حالة \"طلبك اتسجل\" من غير أي رقم", () => {
    const result = resolveRequestTrack({ kind: "ok", data: { state: "pending", lab } }, null, "nour-lab");
    expect(result).toEqual({ kind: "pending", lab });
    expect(JSON.stringify(result)).not.toContain(REF);
    expect(resolveRequestTrack({ kind: "ok", data: { state: "closed", lab } }, null)).toEqual({ kind: "closed", lab });
  });

  it("توكن غلط أو معمل مختلف أو حد = شاشة لطيفة", () => {
    expect(resolveRequestTrack({ kind: "not_found" }, null)).toEqual({ kind: "unavailable", reason: "not_found" });
    expect(resolveRequestTrack({ kind: "rate_limited" }, null)).toEqual({ kind: "unavailable", reason: "rate_limited" });
    expect(resolveRequestTrack({ kind: "error" }, null)).toEqual({ kind: "unavailable", reason: "error" });
    expect(resolveRequestTrack({ kind: "ok", data: { state: "pending", lab } }, null, "other-lab")).toEqual({
      kind: "unavailable",
      reason: "not_found",
    });
    expect(resolveRequestTrack({ kind: "ok", data: { state: "pending", lab: { ...lab, slug: null } } }, null, "nour-lab")).toEqual({
      kind: "unavailable",
      reason: "not_found",
    });
  });
});

describe("رد get_request_tracking", () => {
  it("بيقرا الحقول المسموحة وبيشيل أي حاجة زيادة", () => {
    const result = parseRequestTracking(
      rpcResponse({
        doctor_phone: "01012345678",
        patient_name: "مريض سري",
        lab_id: "00000000-0000-0000-0000-000000000000",
        track_token: TOKEN,
        price: 900,
        lab: { name: "معمل النور", theme: "rose", logo_path: null, whatsapp: "01011112222", phone: null, slug: "nour-lab", id: "x" },
      }),
      "https://x.supabase.co",
    );
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    const text = JSON.stringify(result.data);
    expect(text).not.toContain("01012345678");
    expect(text).not.toContain("مريض سري");
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain("900");
    expect(text).not.toContain(REF);
    expect(text).not.toContain("د. أحمد");
    expect(Object.keys(result.data).sort()).toEqual(["lab", "state"]);
    expect(Object.keys(result.data.lab).sort()).toEqual(["logoUrl", "name", "phone", "slug", "theme", "whatsapp"]);
    expect(result.data.state).toBe("pending");
    expect(result.data.lab.theme).toBe("rose");
  });

  it("null أو شكل غلط = مش موجود، والحد = rate_limited", () => {
    expect(parseRequestTracking(null)).toEqual({ kind: "not_found" });
    expect(parseRequestTracking("x")).toEqual({ kind: "not_found" });
    expect(parseRequestTracking({ status: "hacked", created_at: "2026-01-01" })).toEqual({ kind: "not_found" });
    expect(parseRequestTracking({ error: "rate_limited" })).toEqual({ kind: "rate_limited" });
  });

  it("سبب الرفض ومدة الانتهاء ما بيتقروش، والطلب اللي لسه ما نزلش = pending", () => {
    const pending = parseRequestTracking(rpcResponse({ reject_reason: "سر", order: { number: 5, status: "design" } }));
    expect(pending.kind === "ok" && pending.data.state).toBe("pending");
    expect(JSON.stringify(pending)).not.toContain("سر");

    const rejected = parseRequestTracking(rpcResponse({ status: "rejected", reject_reason: "مش شغلنا", reviewed_at: "2026-11-30T12:00:00Z" }));
    expect(rejected.kind === "ok" && rejected.data.state).toBe("closed");
    expect(JSON.stringify(rejected)).not.toContain("مش شغلنا");
    expect(JSON.stringify(rejected)).not.toContain("2026-12-30");
  });

  it("نزل أوردر = converted، من غير ما رقم الأوردر أو بياناته تدخل الـ view model", () => {
    const accepted = parseRequestTracking(
      rpcResponse({
        status: "accepted",
        reviewed_at: "2026-11-30T12:00:00Z",
        order: { number: 42, status: "manufacture", cancelled: false, procedure: "تاج زيركون", track_token: TOKEN },
      }),
    );
    expect(accepted.kind === "ok" && accepted.data.state).toBe("converted");
    const text = JSON.stringify(accepted);
    for (const leak of [REF, "42", "تاج زيركون", TOKEN]) expect(text).not.toContain(leak);

    const orphan = parseRequestTracking(rpcResponse({ status: "accepted", order: null }));
    expect(orphan.kind === "ok" && orphan.data.state).toBe("closed");
  });
});

describe("طلباتي على الجهاز", () => {
  it("مفتاح لكل معمل", () => {
    expect(myRequestsKey("nour-lab")).toBe("dentkit-lp-requests:nour-lab");
  });

  it("بيتجاهل الداتا البايظة والتوكنات الغلط", () => {
    expect(parseSavedRequests(null)).toEqual([]);
    expect(parseSavedRequests("{bad json")).toEqual([]);
    expect(parseSavedRequests(JSON.stringify({ token: TOKEN }))).toEqual([]);
    const list = parseSavedRequests(
      JSON.stringify([
        { token: TOKEN, orderToken: ORDER_TOKEN, orderNumber: 42, at: "2026-11-30T10:00:00Z", services: ["زيركون", 5] },
        { token: "short", at: "x" },
      ]),
    );
    expect(list).toEqual([{ token: TOKEN, orderToken: ORDER_TOKEN, orderNumber: 42, at: "2026-11-30T10:00:00Z", services: ["زيركون"] }]);
  });

  it("الإدخالات القديمة: الرقم المرجعي بيتشال، واللينك رابط الطلب اللي بيحوّل للأوردر", () => {
    const [old] = parseSavedRequests(JSON.stringify([{ token: TOKEN, ref: REF, at: "2026-11-30T10:00:00Z", services: [] }]));
    expect(old).toEqual({ token: TOKEN, orderToken: null, orderNumber: null, at: "2026-11-30T10:00:00Z", services: [] });
    expect(JSON.stringify(old)).not.toContain(REF);
    expect(savedRequestHref("nour-lab", old)).toBe(`/l/nour-lab/track/${TOKEN}`);
  });

  it("رقم أو توكن أوردر بايظ بيتشال، واللينك متابعة الأوردر لو موجود", () => {
    const [entry] = parseSavedRequests(
      JSON.stringify([{ token: TOKEN, orderToken: "../x", orderNumber: "42", at: "2026-11-30T10:00:00Z", services: [] }]),
    );
    expect(entry).toMatchObject({ orderToken: null, orderNumber: null });
    expect(savedRequestHref("nour-lab", { token: TOKEN, orderToken: ORDER_TOKEN })).toBe(`/track/${ORDER_TOKEN}`);
  });

  it("الأحدث الأول، من غير تكرار، وبحد أقصى", () => {
    const make = (index: number) => ({
      token: index.toString(16).padStart(64, "0"),
      orderToken: null,
      orderNumber: index,
      at: "2026-11-30",
      services: [],
    });
    let list = [] as ReturnType<typeof parseSavedRequests>;
    for (let index = 1; index <= MY_REQUESTS_MAX + 3; index += 1) list = addSavedRequest(list, make(index));
    expect(list).toHaveLength(MY_REQUESTS_MAX);
    expect(list[0].orderNumber).toBe(MY_REQUESTS_MAX + 3);
    list = addSavedRequest(list, make(MY_REQUESTS_MAX + 1));
    expect(list[0].orderNumber).toBe(MY_REQUESTS_MAX + 1);
    expect(new Set(list.map((item) => item.token)).size).toBe(list.length);
    expect(addSavedRequest(list, { token: "bad", orderToken: null, orderNumber: null, at: "x", services: [] })).toEqual(list);
  });
});

describe("مفيش رقم مرجعي ولا تتبع تاني في الواجهة", () => {
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const files = [
    "src/components/lab-page/request-success.tsx",
    "src/components/lab-page/my-requests.tsx",
    "src/components/lab-page/request-form.tsx",
    "src/components/lab-page/request-track-pending.tsx",
    "src/components/lab-page-pending-strip.tsx",
    "src/app/l/[slug]/actions.ts",
  ];

  it("ولا ملف بيعرض أو بيبعت ref", () => {
    for (const file of files) {
      const source = read(file);
      expect(source, file).not.toMatch(/\bref_code\b|\.ref\b|\bref:/);
      expect(source, file).not.toContain("رقم الشغلانة");
    }
  });

  it("فيو المتابعة القديم اتشال", () => {
    expect(() => read("src/components/lab-page/request-tracking-view.tsx")).toThrow();
  });
});

describe("migration المتابعة", () => {
  it("موجودة والمتابعة لـ service_role بس وSECURITY DEFINER بـ search_path", () => {
    expect(migrationFile).toBeTruthy();
    expect(migration).toMatch(/grant execute on function public\.get_request_tracking\(text, text\) to service_role;/);
    expect(migration).toMatch(/revoke all on function public\.get_request_tracking\(text, text\) from public, anon, authenticated;/);
    expect(migration).not.toMatch(/get_request_tracking\(text, text\) to (anon|authenticated)/);
    const body = migration.slice(migration.indexOf("function public.get_request_tracking"), migration.indexOf("$$;", migration.indexOf("function public.get_request_tracking")));
    expect(body).toContain("security definer");
    expect(body).toContain("set search_path = public");
    expect(body).not.toMatch(/'doctor_phone'|'patient_name'|'track_token'|'portal_token'|'lab_id'/);
  });

  it("بتتأكد إن 044 اتطبقت والتوكن عشوائي مش الرقم المرجعي", () => {
    expect(migration).toContain("to_regclass('public.order_requests') is null");
    expect(migration).toContain("gen_random_uuid()");
    expect(migration).toContain("'^[a-f0-9]{64}$'");
  });
});
