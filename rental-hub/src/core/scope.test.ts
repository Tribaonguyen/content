import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import { accessibleBuildingIds, canAccessBuilding } from "@/core/scope";
import { buildings } from "@/db/schema/core";
import { roleCan } from "@/core/permissions";

describe("Phân quyền theo phạm vi chủ đầu tư", () => {
  let ids: Record<string, string> = {};
  beforeAll(async () => {
    const db = await setupTestDb();
    const rows = await db.select().from(buildings);
    ids = Object.fromEntries(rows.map((r) => [r.code, r.id]));
  }, 60_000);

  it("admin thấy tất cả", async () => {
    expect(await accessibleBuildingIds(await userByEmail(DEMO.admin))).toBe("all");
  });

  it("CĐT An Phát chỉ thấy 2 tòa của mình, không thấy tòa Bình Minh", async () => {
    const u = await userByEmail(DEMO.investorAP);
    const got = await accessibleBuildingIds(u);
    expect(got).toEqual(expect.arrayContaining([ids.GV01, ids.BT01]));
    expect(got).not.toContain(ids.TD01);
    expect(await canAccessBuilding(u, ids.TD01)).toBe(false);
  });

  it("Quản lý Bình Minh chỉ thấy đúng tòa TD01", async () => {
    const got = await accessibleBuildingIds(await userByEmail(DEMO.managerBM));
    expect(got).toEqual([ids.TD01]);
  });

  it("CĐT chỉ xem, không được sửa", () => {
    expect(roleCan("investor", "invoice.view")).toBe(true);
    expect(roleCan("investor", "invoice.manage")).toBe(false);
    expect(roleCan("investor", "tenant.view_sensitive")).toBe(false);
  });

  it("tòa bị lưu trữ không còn trong phạm vi", async () => {
    const db = await setupTestDb();
    await db.update(buildings).set({ archivedAt: new Date() }).where(eq(buildings.id, ids.BT01));
    const got = await accessibleBuildingIds(await userByEmail(DEMO.managerAP));
    expect(got).not.toContain(ids.BT01);
    await db.update(buildings).set({ archivedAt: null }).where(eq(buildings.id, ids.BT01));
  });
});
