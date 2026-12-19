import { describe, expect, it } from "vitest";
import { TOUR_STEPS, setupSteps } from "./onboarding";

describe("setupSteps", () => {
  const fresh = { doctors: 0, prices: 0, orders: 0, labInfo: false, drive: "todo" as const };
  const byKey = (steps: ReturnType<typeof setupSteps>, key: string) => steps.find((s) => s.key === key)!;

  it("معمل جديد خالص: 5 خطوات بالترتيب ومفيش حاجة خلصانة", () => {
    const steps = setupSteps(fresh, null);
    expect(steps.map((s) => s.key)).toEqual(["lab", "doctor", "prices", "drive", "order"]);
    expect(steps.every((s) => !s.done)).toBe(true);
    expect(byKey(steps, "prices").href).toBe("/settings?tab=work");
    expect(byKey(steps, "drive").href).toBe("/settings?tab=drive");
  });

  it("بعد أول دكتور: الأسعار بتفتح تبويب أسعاره", () => {
    const steps = setupSteps({ ...fresh, doctors: 1 }, "doc-1");
    expect(byKey(steps, "doctor").done).toBe(true);
    expect(byKey(steps, "prices").href).toBe("/doctors/doc-1?tab=prices");
  });

  it("درايف مربوط بيتعلّم، ولو مش متاح على السيرفر الخطوة بتختفي", () => {
    expect(byKey(setupSteps({ ...fresh, drive: "done" }, null), "drive").done).toBe(true);
    expect(setupSteps({ ...fresh, drive: "off" }, null).map((s) => s.key)).not.toContain("drive");
  });

  it("كل خطوة ليها شرح ليه مهمة", () => {
    for (const step of setupSteps(fresh, null)) expect(step.why.length).toBeGreaterThan(0);
  });
});

describe("TOUR_STEPS", () => {
  it("بتبدأ وبتخلص بكارت في النص", () => {
    expect(TOUR_STEPS[0].target).toBeNull();
    expect(TOUR_STEPS[TOUR_STEPS.length - 1].target).toBeNull();
  });
});
