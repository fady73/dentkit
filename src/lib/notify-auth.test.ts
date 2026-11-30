import { beforeEach, describe, expect, it, vi } from "vitest";

const dispatchPending = vi.fn(async (_options?: unknown) => ({ claimed: 0, sent: 0, skippedRows: 0, failed: 0, retry: 0 }));
vi.mock("@/lib/notify", () => ({ dispatchPending: (options?: unknown) => dispatchPending(options) }));

import { checkDispatchAuth, safeEqual } from "./notify-auth";
import { GET, POST } from "@/app/api/internal/notify-dispatch/route";

const ENV = { NOTIFY_DISPATCH_SECRET: "dispatch-secret-123", CRON_SECRET: "cron-secret-456" };
const req = (headers: Record<string, string> = {}, method = "POST", path = "") =>
  new Request(`https://dentkit.test/api/internal/notify-dispatch${path}`, { method, headers });

describe("safeEqual", () => {
  it("بيقارن صح حتى مع اختلاف الطول", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "x")).toBe(false);
  });
});

describe("checkDispatchAuth", () => {
  it("من غير بيانات اعتماد: missing", () => {
    expect(checkDispatchAuth(req(), ENV)).toBe("missing");
  });
  it("السر الصح في x-notify-secret: ok", () => {
    expect(checkDispatchAuth(req({ "x-notify-secret": ENV.NOTIFY_DISPATCH_SECRET }), ENV)).toBe("ok");
  });
  it("Bearer CRON_SECRET: ok", () => {
    expect(checkDispatchAuth(req({ authorization: `Bearer ${ENV.CRON_SECRET}` }), ENV)).toBe("ok");
  });
  it("سر غلط أو Bearer غلط: denied", () => {
    expect(checkDispatchAuth(req({ "x-notify-secret": "nope" }), ENV)).toBe("denied");
    expect(checkDispatchAuth(req({ authorization: "Bearer nope" }), ENV)).toBe("denied");
    expect(checkDispatchAuth(req({ authorization: ENV.CRON_SECRET }), ENV)).toBe("denied");
  });
  it("سر الـ cron مايفتحش بالهيدر الأول والعكس", () => {
    expect(checkDispatchAuth(req({ "x-notify-secret": ENV.CRON_SECRET }), ENV)).toBe("denied");
    expect(checkDispatchAuth(req({ authorization: `Bearer ${ENV.NOTIFY_DISPATCH_SECRET}` }), ENV)).toBe("denied");
  });
  it("لو متغيرات السيرفر مش متظبطة مفيش حاجة بتعدّي (حتى هيدر فاضي)", () => {
    expect(checkDispatchAuth(req({ "x-notify-secret": "anything" }), {})).toBe("denied");
    expect(checkDispatchAuth(req({ "x-notify-secret": "" }), { NOTIFY_DISPATCH_SECRET: "" })).toBe("missing");
    expect(checkDispatchAuth(req({ authorization: "Bearer undefined" }), {})).toBe("denied");
    expect(checkDispatchAuth(req({ authorization: "Bearer " }), { CRON_SECRET: "" })).toBe("denied");
  });
});

describe("/api/internal/notify-dispatch", () => {
  beforeEach(() => {
    dispatchPending.mockClear();
    vi.stubEnv("NOTIFY_DISPATCH_SECRET", ENV.NOTIFY_DISPATCH_SECRET);
    vi.stubEnv("CRON_SECRET", ENV.CRON_SECRET);
  });

  it("من غير سر: 401 ومايشغّلش الإرسال", async () => {
    const res = await POST(req());
    expect(res.status).toBe(401);
    expect(dispatchPending).not.toHaveBeenCalled();
  });

  it("سر غلط: 403 ومايشغّلش الإرسال", async () => {
    for (const handler of [GET, POST]) {
      const res = await handler(req({ "x-notify-secret": "wrong" }));
      expect(res.status).toBe(403);
    }
    expect(dispatchPending).not.toHaveBeenCalled();
  });

  it("السر الصح: بيشغّل الإرسال ويرجّع الملخص", async () => {
    const res = await POST(req({ "x-notify-secret": ENV.NOTIFY_DISPATCH_SECRET }, "POST", "?limit=500"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ claimed: 0, sent: 0 });
    expect(dispatchPending).toHaveBeenCalledWith({ limit: 100 });
  });

  it("Vercel Cron (GET + Bearer): شغّال", async () => {
    const res = await GET(req({ authorization: `Bearer ${ENV.CRON_SECRET}` }, "GET"));
    expect(res.status).toBe(200);
    expect(dispatchPending).toHaveBeenCalledWith({ limit: undefined });
  });
});
