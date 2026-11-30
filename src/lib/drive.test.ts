import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { driveFileId, drivePath, readDriveState, signDriveState } from "@/lib/drive";

describe("drive", () => {
  const original = process.env.WHATSAPP_TOKEN_KEY;

  beforeEach(() => {
    process.env.WHATSAPP_TOKEN_KEY = "test-key-one";
  });

  afterEach(() => {
    process.env.WHATSAPP_TOKEN_KEY = original;
  });

  it("يطلع معرّف الملف من المسار", () => {
    expect(driveFileId(drivePath("abc"))).toBe("abc");
    expect(driveFileId("lab/order/file.stl")).toBeNull();
  });

  it("يقبل حالة الربط اللي لسه صالحة ويرفض التالفة", () => {
    const state = signDriveState("lab-1");
    expect(readDriveState(state)).toBe("lab-1");
    expect(readDriveState(`${state}x`)).toBeNull();
  });
});
