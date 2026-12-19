import { describe, expect, it } from "vitest";
import { TOUR_STEPS, setupSteps } from "./onboarding";

describe("setupSteps", () => {
  it("معمل جديد خالص: ولا خطوة خلصانة، والأسعار بتودي للإعدادات", () => {
    const steps = setupSteps({ doctors: 0, prices: 0, orders: 0 }, null);
    expect(steps.map((s) => s.done)).toEqual([false, false, false]);
    expect(steps[1].href).toBe("/settings");
  });

  it("بعد أول دكتور: الأسعار بتفتح تبويب أسعاره", () => {
    const steps = setupSteps({ doctors: 1, prices: 0, orders: 0 }, "doc-1");
    expect(steps[0].done).toBe(true);
    expect(steps[1].href).toBe("/doctors/doc-1?tab=prices");
  });

  it("كل خطوة ليها شرح ليه مهمة", () => {
    for (const step of setupSteps({ doctors: 0, prices: 0, orders: 0 }, null)) expect(step.why.length).toBeGreaterThan(0);
  });
});

describe("TOUR_STEPS", () => {
  it("بتبدأ وبتخلص بكارت في النص", () => {
    expect(TOUR_STEPS[0].target).toBeNull();
    expect(TOUR_STEPS[TOUR_STEPS.length - 1].target).toBeNull();
  });
});
