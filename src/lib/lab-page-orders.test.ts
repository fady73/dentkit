import { describe, expect, it } from "vitest";
import {
  LAB_PAGE_DAILY_AUTO_ORDERS,
  LAB_PAGE_DEFAULT_DUE_DAYS,
  UNSPECIFIED_WORK_TYPE,
  buildOrderNotes,
  dailyCapReached,
  doctorNameKey,
  failureMessage,
  matchDoctorsByPhone,
  needsUpgrade,
  newOrderToastTitle,
  orderDueDate,
  phoneKey,
  pickDoctor,
  raceWinner,
  resolveWorkType,
  toPendingItem,
  type DoctorCandidate,
} from "./lab-page-orders";

const LAB = "lab-1";

function doctor(over: Partial<DoctorCandidate> & { id: string }): DoctorCandidate {
  return { lab_id: LAB, name: "د. أحمد", phone: "01012345678", created_at: "2026-01-01T00:00:00Z", ...over };
}

describe("توحيد الموبايل", () => {
  it("كل أشكال نفس الرقم بتطلع نفس المفتاح", () => {
    for (const value of ["01012345678", "+201012345678", "00201012345678", "201012345678", "1012345678", "٠١٠١٢٣٤٥٦٧٨", "۰۱۰۱۲۳۴۵۶۷۸", "010 1234 5678", "010-1234-5678"]) {
      expect(phoneKey(value)).toBe("01012345678");
    }
  });

  it("الفاضي والغريب ما بيتطابقش مع حاجة", () => {
    expect(phoneKey("")).toBe("");
    expect(phoneKey(null)).toBe("");
    expect(matchDoctorsByPhone("123", [doctor({ id: "a", phone: "123" })], LAB)).toEqual([]);
  });
});

describe("مطابقة الدكتور", () => {
  it("دكتور واحد بنفس الرقم (حتى لو متسجل +20)", () => {
    const doctors = [doctor({ id: "a", phone: "+201012345678" }), doctor({ id: "b", phone: "01099999999" })];
    const matches = matchDoctorsByPhone("01012345678", doctors, LAB);
    expect(matches.map((d) => d.id)).toEqual(["a"]);
    expect(pickDoctor(matches, "د. أحمد")?.id).toBe("a");
  });

  it("مفيش: null (السيرفر بيعمل دكتور جديد)", () => {
    expect(pickDoctor(matchDoctorsByPhone("01011111111", [doctor({ id: "a" })], LAB), "أحمد")).toBe(null);
  });

  it("نفس المعمل بس: دكتور معمل تاني بنفس الرقم ما بيتربطش", () => {
    const doctors = [doctor({ id: "other-lab", lab_id: "lab-2" })];
    expect(matchDoctorsByPhone("01012345678", doctors, LAB)).toEqual([]);
  });

  it("أكتر من واحد: نفس الاسم الأول", () => {
    const doctors = [
      doctor({ id: "a", name: "د. محمد", orders: 50 }),
      doctor({ id: "b", name: "دكتور أحمد", orders: 1, created_at: "2026-05-01T00:00:00Z" }),
    ];
    expect(pickDoctor(doctors, "د احمد")?.id).toBe("b");
  });

  it("أكتر من واحد من غير نفس الاسم: الأكتر طلبات، وبعدين آخر طلب، وبعدين الأقدم", () => {
    expect(pickDoctor([doctor({ id: "a", orders: 2 }), doctor({ id: "b", orders: 7 })], "سارة")?.id).toBe("b");
    expect(
      pickDoctor(
        [doctor({ id: "a", orders: 3, last_order_at: "2026-02-01" }), doctor({ id: "b", orders: 3, last_order_at: "2026-03-01" })],
        "سارة",
      )?.id,
    ).toBe("b");
    expect(
      pickDoctor([doctor({ id: "new", created_at: "2026-06-01T00:00:00Z" }), doctor({ id: "old", created_at: "2025-06-01T00:00:00Z" })], "سارة")?.id,
    ).toBe("old");
  });

  it("الاسم بيتقارن من غير د./دكتور وبتوحيد الحروف", () => {
    expect(doctorNameKey("د. أحمد علي")).toBe(doctorNameKey("احمد علي"));
    expect(doctorNameKey("دكتورة فاطمة")).toBe(doctorNameKey("فاطمه"));
    expect(doctorNameKey("Dr. Mona")).toBe("mona");
  });

  it("سباق إضافة نفس الدكتور: الكل بيختار نفس الأقدم", () => {
    const list = [doctor({ id: "z", created_at: "2026-01-01T00:00:01Z" }), doctor({ id: "y", created_at: "2026-01-01T00:00:00Z" })];
    expect(raceWinner(list)?.id).toBe("y");
    expect(raceWinner([...list].reverse())?.id).toBe("y");
    expect(raceWinner([])).toBe(null);
  });
});

describe("الخدمة ← نوع الشغل", () => {
  const types = [
    { code: "zircon", name: "تاج زيركون", is_active: true },
    { code: "emax", name: "إي ماكس", is_active: true },
    { code: "old", name: "فينير", is_active: false },
    { code: "other", name: "أخرى", is_active: true },
  ];

  it("مطابقة تامة بالاسم", () => {
    expect(resolveWorkType(["إي ماكس"], types)).toEqual({ code: "emax", matched: true });
  });

  it("أقرب كلمات", () => {
    expect(resolveWorkType(["زيركون كامل"], types)).toEqual({ code: "zircon", matched: true });
  });

  it("بيطابق جمع وتأنيث اسم الخدمة مع نوع الشغل", () => {
    const named = [
      { code: "temp_crown", name: "تاج مؤقت", is_active: true },
      { code: "other", name: "أخرى", is_active: true },
    ];
    expect(resolveWorkType(["تيجان مؤقتة"], named)).toEqual({ code: "temp_crown", matched: true });
  });

  it("النوع المتوقف ما بيتختارش، وبيرجع لـ «أخرى»", () => {
    expect(resolveWorkType(["فينير"], types)).toEqual({ code: "other", matched: false });
  });

  it("من غير «أخرى»: النوع الاحتياطي لو موجود، وإلا null (السيرفر بيعمله)", () => {
    const noOther = types.filter((type) => type.code !== "other");
    expect(resolveWorkType(["حاجة غريبة"], noOther)).toEqual({ code: null, matched: false });
    expect(resolveWorkType(["حاجة غريبة"], [...noOther, { ...UNSPECIFIED_WORK_TYPE, is_active: true }])).toEqual({
      code: UNSPECIFIED_WORK_TYPE.code,
      matched: false,
    });
    expect(UNSPECIFIED_WORK_TYPE.name).toBe("غير محدد — من صفحة المعمل");
  });
});

describe("ميعاد التسليم والملاحظات", () => {
  it("الميعاد اللي الدكتور طلبه لو لسه جاي، وإلا بعد أسبوع", () => {
    expect(orderDueDate("2026-12-10", "2026-11-30")).toEqual({ date: "2026-12-10", defaulted: false });
    expect(orderDueDate(null, "2026-11-30")).toEqual({ date: "2026-12-07", defaulted: true });
    expect(orderDueDate("2026-11-01", "2026-11-30").defaulted).toBe(true);
    expect(LAB_PAGE_DEFAULT_DUE_DAYS).toBe(7);
  });

  it("الملاحظات فيها كلام الدكتور والإجابات والأصل، ومن غير موبايل ولا الرقم المرجعي", () => {
    const request = {
      notes: "لون فاتح شوية",
      services: ["زيركون"],
      patient_age: 40,
      clinic_name: "عيادة النور",
      ref_code: "123456",
      answers: [{ label: "نوع الطبعة", value: "ديجيتال" }, { label: "", value: "x" }, "bad"],
    };
    const notes = buildOrderNotes(request, { dueDefaulted: true, workTypeMatched: false });
    expect(notes).toContain("لون فاتح شوية");
    expect(notes).toContain("من صفحة المعمل");
    expect(notes).not.toContain("123456");
    expect(notes).not.toContain("#");
    expect(notes).toContain("المطلوب: زيركون");
    expect(notes).toContain("سن المريض: 40");
    expect(notes).toContain("العيادة: عيادة النور");
    expect(notes).toContain("- نوع الطبعة: ديجيتال");
    expect(notes).toContain("غير محدد");
    expect(notes).toContain("7 أيام");
    expect(notes).not.toMatch(/01\d{9}/);
  });

  it("الملاحظات ليها حد أقصى", () => {
    const notes = buildOrderNotes({ notes: "ا".repeat(5000), services: [], patient_age: null, clinic_name: null, answers: null });
    expect(Array.from(notes).length).toBeLessThanOrEqual(2000);
  });
});

describe("الحد اليومي", () => {
  it(`${LAB_PAGE_DAILY_AUTO_ORDERS} في اليوم وبعدها الطلبات بتستنى المراجعة`, () => {
    expect(LAB_PAGE_DAILY_AUTO_ORDERS).toBe(40);
    expect(dailyCapReached(0)).toBe(false);
    expect(dailyCapReached(39)).toBe(false);
    expect(dailyCapReached(40)).toBe(true);
    expect(dailyCapReached(3, 3)).toBe(true);
    expect(dailyCapReached(Number.NaN)).toBe(false);
  });
});

describe("رسايل الفشل", () => {
  it("حد الباقة والميزة محتاجين ترقية، والباقي لأ", () => {
    expect(needsUpgrade("plan_limit")).toBe(true);
    expect(needsUpgrade("feature_off")).toBe(true);
    expect(needsUpgrade("daily_cap")).toBe(false);
    expect(needsUpgrade("error")).toBe(false);
    expect(failureMessage("plan_limit", { limit: 40 })).toContain("40");
    expect(failureMessage("daily_cap")).toContain(String(LAB_PAGE_DAILY_AUTO_ORDERS));
  });
});

describe("اللي بيوصل للمتصفح", () => {
  it("الطلب المعلّق من غير موبايل الدكتور ولا الرقم المرجعي (المالك والفني زي بعض)", () => {
    const item = toPendingItem({
      id: "r1",
      doctor_name: "د. أحمد",
      patient_name: "منى",
      services: ["زيركون"],
      teeth: ["11", "21"],
      created_at: "2026-11-30T10:00:00Z",
      ...({ doctor_phone: "01012345678", price: 900, ref_code: "123456" } as object),
    } as Parameters<typeof toPendingItem>[0]);
    expect(item).toEqual({
      id: "r1",
      doctorName: "د. أحمد",
      patientName: "منى",
      services: ["زيركون"],
      teethCount: 2,
      createdAt: "2026-11-30T10:00:00Z",
    });
    expect(JSON.stringify(item)).not.toMatch(/01\d{9}|900|123456/);
  });

  it("التوست: طلب جديد من د. X", () => {
    expect(newOrderToastTitle("د. أحمد")).toBe("طلب جديد من د. أحمد");
    expect(newOrderToastTitle("أحمد")).toBe("طلب جديد من د. أحمد");
    expect(newOrderToastTitle("  ")).toBe("طلب جديد من صفحة المعمل");
  });
});
