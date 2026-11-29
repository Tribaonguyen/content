import { beforeAll, describe, expect, it } from "vitest";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import { searchInventory, getInventoryItem } from "@/core/inventory";
import { marketStats } from "@/core/market";
import { normalizeDistrict, matchesInventoryFilter, type InventoryItem } from "@/core/inventory-logic";
import { percentile, aggregateMarket } from "@/core/market-logic";

describe("Kho phòng bán hợp nhất", () => {
  beforeAll(async () => { await setupTestDb(); }, 120_000);

  it("sale thấy cả phòng nội bộ trống/sắp trống và tin nguồn ngoài", async () => {
    const items = await searchInventory(await userByEmail(DEMO.sales));
    expect(items.some((i) => i.kind === "room")).toBe(true);
    expect(items.some((i) => i.kind === "listing")).toBe(true);
    expect(items.every((i) => i.kind === "listing" || i.sourceLabel.startsWith("Nội bộ"))).toBe(true);
    // Tin đã cho thuê không xuất hiện
    expect(items.some((i) => i.kind === "listing" && i.code === "B4")).toBe(false);
  });

  it("quản lý Bình Minh chỉ thấy phòng nội bộ của tòa TD01 (phạm vi), vẫn thấy nguồn ngoài", async () => {
    const items = await searchInventory(await userByEmail(DEMO.managerBM), { source: "internal" });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.sourceLabel.includes("Bình Minh"))).toBe(true);
  });

  it("lọc giá, quận (không dấu, viết tắt), đặc điểm bắt buộc", async () => {
    const u = await userByEmail(DEMO.sales);
    const items = await searchInventory(u, { source: "external", districts: ["binh thanh"], priceMax: 5_000_000, features: { window: "troi" } });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.price <= 5_000_000 && i.features.window === "troi" && normalizeDistrict(i.districtOld) === "binh thanh")).toBe(true);
  });

  it("có thông tin giữ chỗ đang hiệu lực", async () => {
    const items = await searchInventory(await userByEmail(DEMO.sales), { source: "external", q: "vo van tan G02" });
    expect(items[0]?.hold?.salesName).toBeTruthy();
  });

  it("phòng nội bộ ngoài phạm vi → getInventoryItem trả null", async () => {
    const admin = await userByEmail(DEMO.admin);
    const gv = (await searchInventory(admin, { source: "internal", q: "Gò Vấp" }))[0];
    expect(gv).toBeTruthy();
    expect(await getInventoryItem(await userByEmail(DEMO.managerBM), "room", gv.id)).toBeNull();
    expect(await getInventoryItem(admin, "room", gv.id)).not.toBeNull();
  });

  it("dữ liệu thị trường: giá chốt + giá rao, ẩn nhóm ít mẫu với người không phải admin", async () => {
    const rows = await marketStats(await userByEmail(DEMO.investorAP), { groupBy: "district" });
    expect(rows.length).toBeGreaterThan(0);
    const thin = rows.filter((r) => r.closed.count > 0 && r.closed.count < 3);
    for (const t of thin) {
      // Không còn đại lượng nào suy ngược được giá chốt
      expect(t.closed.median).toBeNull();
      expect(t.closed.medianPerM2).toBeNull();
      expect(t.closed.min).toBeNull();
      expect(t.askingVsClosedPct).toBeNull();
    }
    const adminRows = await marketStats(await userByEmail(DEMO.admin), { groupBy: "district" });
    expect(adminRows.some((r) => r.closed.median !== null)).toBe(true);
  });
});

describe("logic thuần", () => {
  it("normalizeDistrict", () => {
    expect(normalizeDistrict("Quận 3")).toBe("3");
    expect(normalizeDistrict("Q.3")).toBe("3");
    expect(normalizeDistrict("BT")).toBe("binh thanh");
    expect(normalizeDistrict("Bình Thạnh")).toBe("binh thanh");
  });
  it("percentile kiểu Excel", () => {
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(3); // làm tròn 2.5 → 3
    expect(percentile([10, 20, 30, 40, 50], 0.25)).toBe(20);
    expect(percentile([], 0.5)).toBeNull();
  });
  it("aggregateMarket gom theo quận × loại", () => {
    const rows = aggregateMarket([
      { kind: "closed", price: 4_000_000, roomType: "studio", areaM2: 20, districtOld: "Bình Thạnh", marketZone: null },
      { kind: "closed", price: 5_000_000, roomType: "studio", areaM2: 25, districtOld: "Binh Thanh", marketZone: null },
      { kind: "asking", price: 5_500_000, roomType: "studio", areaM2: null, districtOld: "Bình Thạnh", marketZone: null },
    ], "district");
    expect(rows).toHaveLength(1);
    expect(rows[0].closed.median).toBe(4_500_000);
    expect(rows[0].asking.median).toBe(5_500_000);
    expect(rows[0].askingVsClosedPct).toBe(22.2);
  });
  it("matchesInventoryFilter: hideHeld, availableBy", () => {
    const it0 = { price: 1, areaM2: 20, roomType: "studio", districtOld: "Q3", features: {}, availableFrom: "2026-12-20", hold: null } as unknown as InventoryItem;
    expect(matchesInventoryFilter(it0, { availableBy: "2026-12-10" }, "2026-11-29")).toBe(false);
    expect(matchesInventoryFilter(it0, { availableBy: "2026-12-31" }, "2026-11-29")).toBe(true);
  });
});
