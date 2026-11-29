/** Smoke test: các khối section/widget render được với dữ liệu demo và tôn trọng phạm vi. */
import { beforeAll, describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import type { ReactElement } from "react";
import { eq } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import { buildings } from "@/db/schema/core";
import { invoices } from "@/db/schema/billing";
import { BuildingBillingSection, CollectionWidget, RoomBillingSection } from "./components/sections";
import manifest from "./manifest";

let gvId = "";
let roomId = "";
beforeAll(async () => {
  const db = await setupTestDb();
  const [gv] = await db.select().from(buildings).where(eq(buildings.code, "GV01"));
  gvId = gv.id;
  const [inv] = await db.select().from(invoices).where(eq(invoices.buildingId, gv.id)).limit(1);
  roomId = inv.roomId;
}, 120_000);

const html = async (node: Promise<unknown> | unknown) => renderToString((await node) as ReactElement);

describe("manifest billing", () => {
  it("khai báo đủ nav + khối", () => {
    expect(manifest.nav.map((n) => n.href)).toContain("/billing");
    expect(manifest.roomSections?.[0]).toMatchObject({ title: "Hóa đơn & công nợ", order: 30, permission: "invoice.view" });
    expect(manifest.buildingSections?.[0]).toMatchObject({ title: "Dịch vụ & thu tiền", order: 20, permission: "invoice.view" });
    expect(manifest.dashboardWidgets?.[0]).toMatchObject({ title: "Thu tiền", order: 20, permission: "invoice.view" });
  });

  it("render khối phòng / tòa / tổng quan", async () => {
    const mgr = await userByEmail(DEMO.managerAP);
    const room = await html(RoomBillingSection({ roomId, buildingId: gvId, user: mgr }));
    expect(room).toContain("Tổng còn nợ");
    expect(room).toContain("/invoices/");
    const bld = await html(BuildingBillingSection({ buildingId: gvId, user: mgr }));
    expect(bld).toContain("Bảng giá dịch vụ");
    expect(bld).toContain("Tiền điện");
    const dash = await html(CollectionWidget({ user: mgr }));
    expect(dash).toContain("Tháng 10/2026");
    expect(dash).toContain("Tỷ lệ thu");
  });

  it("ngoài phạm vi → không lộ dữ liệu", async () => {
    const bm = await userByEmail(DEMO.managerBM);
    expect(await html(RoomBillingSection({ roomId, buildingId: gvId, user: bm }))).toContain("Không có quyền");
    expect(await html(BuildingBillingSection({ buildingId: gvId, user: bm }))).toContain("Không có quyền");
  });
});
