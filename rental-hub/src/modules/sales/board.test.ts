/**
 * Tích hợp BẢNG HÀNG: phạm vi, quyền sửa chính sách, sơ đồ phòng, trang công khai không lộ dữ liệu nội bộ.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { and, eq } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import { auditLogs, buildings, rooms } from "@/db/schema/core";
import type { SessionUser } from "@/core/auth/session";
import { ForbiddenError } from "@/core/errors";

const session = vi.hoisted(() => ({ user: null as SessionUser | null }));
vi.mock("@/core/auth/session", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/core/auth/session")>();
  return {
    ...orig,
    requireUser: async () => session.user!,
    requirePermission: async (p: Parameters<typeof orig.can>[1]) => {
      if (!orig.can(session.user!, p)) throw new Error("REDIRECT_DENIED");
      return session.user!;
    },
  };
});
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

const { default: BoardPage } = await import("@/app/(app)/sales/board/page");
const { default: BuildingBoardPage } = await import("@/app/(app)/sales/board/[buildingId]/page");
const { default: PolicyPage } = await import("@/app/(app)/sales/board/[buildingId]/policy/page");
const { default: ExternalPage } = await import("@/app/(app)/sales/board/nguon/[partnerId]/page");
const { default: PublicPage } = await import("@/app/s/[token]/page");
const { listBoard, getBuildingBoard, getExternalBoard, updateSalesPolicy } = await import("./board");
const { createHold, createShareCollection, releaseHold } = await import("./service");

const html = (el: unknown) => renderToStaticMarkup(el as ReactElement);
const sp = (o: Record<string, string> = {}) => ({ searchParams: Promise.resolve(o) });
const bp = (id: string, o: Record<string, string> = {}) => ({ params: Promise.resolve({ buildingId: id }), ...sp(o) });

let db: Awaited<ReturnType<typeof setupTestDb>>;
let sales: SessionUser, managerAP: SessionUser, managerBM: SessionUser, admin: SessionUser;
let bid: Record<string, string>;

beforeAll(async () => {
  db = await setupTestDb();
  [sales, managerAP, managerBM, admin] = await Promise.all([
    userByEmail(DEMO.sales), userByEmail(DEMO.managerAP), userByEmail(DEMO.managerBM), userByEmail(DEMO.admin),
  ]);
  bid = Object.fromEntries((await db.select().from(buildings)).map((b) => [b.code, b.id]));
}, 120_000);

describe("Danh sách bảng hàng", () => {
  it("sale thấy tòa trong phạm vi + nguồn ngoài; chip hoa hồng từ chính sách", async () => {
    const { cards } = await listBoard(sales);
    const titles = cards.map((c) => c.title);
    expect(titles).toEqual(expect.arrayContaining(["An Phát Gò Vấp", "An Phát Bình Thạnh", "Nhà trọ Bình Minh"]));
    expect(cards.some((c) => c.kind === "external")).toBe(true);
    expect(cards.find((c) => c.title === "An Phát Gò Vấp")?.commission).toBe("HH 50–80%");
    for (let i = 1; i < cards.length; i++) expect(cards[i - 1].count).toBeGreaterThanOrEqual(cards[i].count);

    session.user = sales;
    const out = html(await BoardPage(sp()));
    expect(out).toContain("Phòng trống");
    expect(out).toContain("An Phát Gò Vấp");
    expect(out).toContain("/sales/inventory"); // Tìm nâng cao
    // lọc không dấu + quận
    const f = html(await BoardPage(sp({ q: "go vap" })));
    expect(f).toContain("An Phát Gò Vấp");
    expect(f).not.toContain("Nhà trọ Bình Minh");
    expect(html(await BoardPage(sp({ d: "Thủ Đức" })))).toContain("Nhà trọ Bình Minh");
  });

  it("managerBM chỉ thấy tòa Bình Minh (nội bộ); tòa An Phát → 404", async () => {
    const { cards } = await listBoard(managerBM);
    const internal = cards.filter((c) => c.kind === "building").map((c) => c.title);
    expect(internal).toEqual(["Nhà trọ Bình Minh"]);
    session.user = managerBM;
    await expect(BuildingBoardPage(bp(bid.GV01))).rejects.toThrow("NOT_FOUND");
    await expect(BuildingBoardPage(bp("khong-phai-uuid"))).rejects.toThrow("NOT_FOUND");
    expect(await getBuildingBoard(managerBM, bid.BT01)).toBeNull();
    expect(await getBuildingBoard(managerBM, bid.TD01)).not.toBeNull();
  });

  it("tòa ngưng phân phối → không có bảng hàng", async () => {
    await db.update(buildings).set({ allowDistribution: false }).where(eq(buildings.id, bid.TD01));
    try {
      expect(await getBuildingBoard(sales, bid.TD01)).toBeNull();
      expect((await listBoard(sales)).cards.some((c) => c.title === "Nhà trọ Bình Minh")).toBe(false);
    } finally {
      await db.update(buildings).set({ allowDistribution: true }).where(eq(buildings.id, bid.TD01));
    }
  });
});

describe("Bảng hàng 1 tòa", () => {
  it("sơ đồ theo tầng, chính sách, nút Zalo; sale không có nút Sửa chính sách", async () => {
    session.user = sales;
    const out = html(await BuildingBoardPage(bp(bid.GV01)));
    expect(out).toContain("Sơ đồ phòng");
    expect(out).toContain("T5");
    expect(out).toContain("Copy tin Zalo");
    expect(out).toContain("Báo cập nhật");
    expect(out).toContain("Phí dịch vụ");
    expect(out).toContain("Hoa hồng theo kỳ hạn HĐ");
    expect(out).toContain("Lê Minh Quản");
    expect(out).toContain("https://zalo.me/0900555666");
    expect(out).not.toContain("Sửa chính sách");
    session.user = managerAP;
    expect(html(await BuildingBoardPage(bp(bid.GV01)))).toContain("Sửa chính sách");
  });

  it("lock 1 phòng → ô vàng (held) + sự kiện lock hôm nay; nhả → trống lại", async () => {
    const before = await getBuildingBoard(sales, bid.GV01);
    const cell = before!.cells.find((c) => c.state === "vacant")!;
    const holdId = await createHold(sales, { item: { kind: "room", id: cell.id }, hours: 2 });
    const after = await getBuildingBoard(sales, bid.GV01);
    const c2 = after!.cells.find((c) => c.id === cell.id)!;
    expect(c2.state).toBe("held");
    expect(c2.hold?.salesName).toBe("Ngô Gia Bán");
    expect(after!.events.some((e) => e.kind === "lock" && e.code === cell.code)).toBe(true);
    await releaseHold(sales, holdId);
    expect((await getBuildingBoard(sales, bid.GV01))!.cells.find((c) => c.id === cell.id)!.state).toBe("vacant");
    // phòng reserved (đã cọc) ở BT01 = vàng
    const bt = await getBuildingBoard(sales, bid.BT01);
    const [reserved] = await db.select().from(rooms).where(and(eq(rooms.buildingId, bid.BT01), eq(rooms.status, "reserved")));
    expect(bt!.cells.find((c) => c.id === reserved.id)?.state).toBe("held");
  });

  it("nguồn ngoài: danh sách phòng theo địa chỉ, chính sách đối tác", async () => {
    const ext = (await listBoard(sales)).cards.find((c) => c.kind === "external" && c.title.includes("Võ Văn Tần"))!;
    const url = new URL(ext.href, "http://x");
    const partnerId = url.pathname.split("/").pop()!;
    const a = url.searchParams.get("a")!;
    const g = await getExternalBoard(sales, partnerId, a);
    expect(g!.items.map((i) => i.code).sort()).toEqual(["401", "502", "G02"]);
    session.user = sales;
    const out = html(await ExternalPage({ params: Promise.resolve({ partnerId }), ...sp({ a }) }));
    expect(out).toContain("Danh sách phòng");
    expect(out).toContain("Copy tin Zalo");
    expect(out).toContain("50% tháng đầu");
    await expect(ExternalPage({ params: Promise.resolve({ partnerId }), ...sp({ a: "khong-co" }) })).rejects.toThrow("NOT_FOUND");
  });
});

describe("Sửa chính sách", () => {
  it("sale không sửa được (quyền building.manage); quản lý ngoài phạm vi bị chặn", async () => {
    await expect(updateSalesPolicy(sales, bid.GV01, { rules: ["x"] })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateSalesPolicy(managerBM, bid.GV01, { rules: ["x"] })).rejects.toBeInstanceOf(ForbiddenError);
    session.user = sales;
    await expect(PolicyPage({ params: Promise.resolve({ buildingId: bid.GV01 }) })).rejects.toThrow("REDIRECT_DENIED");
    session.user = managerBM;
    await expect(PolicyPage({ params: Promise.resolve({ buildingId: bid.GV01 }) })).rejects.toThrow("NOT_FOUND");
  });

  it("quản lý tòa lưu chính sách + ghi audit building.sales_policy", async () => {
    session.user = managerAP;
    const form = html(await PolicyPage({ params: Promise.resolve({ buildingId: bid.BT01 }) }));
    expect(form).toContain("Điện | 4.000đ/kWh");
    expect(form).toContain("12 tháng | 80");
    const policy = { fees: [{ label: "Điện", price: "4.200đ/kWh" }], commissionTiers: [{ term: "12 tháng", pct: 70 }], rules: ["Không thú cưng"] };
    await updateSalesPolicy(managerAP, bid.BT01, policy);
    const [b] = await db.select().from(buildings).where(eq(buildings.id, bid.BT01));
    expect(b.salesPolicy).toEqual(policy);
    const logs = await db.select().from(auditLogs).where(and(eq(auditLogs.action, "building.sales_policy"), eq(auditLogs.entityId, bid.BT01)));
    expect(logs.length).toBe(1);
    expect(logs[0].userId).toBe(managerAP.id);
    await updateSalesPolicy(admin, bid.BT01, policy);
  });
});

describe("Trang công khai /s/[token] với ảnh & chính sách", () => {
  it("hiện phí/nội thất/quy định; KHÔNG lộ hoa hồng, ghi chú, địa chỉ đầy đủ", async () => {
    const board = await getBuildingBoard(sales, bid.GV01);
    const picked = board!.cells.filter((c) => c.state === "vacant" && !c.hold).slice(0, 2);
    const r = await createShareCollection(sales, { title: "Phòng Gò Vấp", items: picked.map((c) => ({ kind: "room" as const, id: c.id })) });
    const out = html(await PublicPage({ params: Promise.resolve({ token: r.token }) }));
    const [g] = await db.select().from(buildings).where(eq(buildings.id, bid.GV01));
    expect(out).toContain("Phí dịch vụ, nội thất");
    expect(out).toContain("3.800đ/kWh");
    expect(out).toContain("Máy lạnh");
    expect(out).toContain("Không nuôi thú cưng");
    expect(out).not.toContain("Hoa hồng");
    expect(out).not.toContain("80%");
    expect(out).not.toContain(g.salesPolicy!.note!);
    expect(out).not.toContain(g.salesNote!);
    expect(out).not.toContain(g.address);
    expect(out).not.toContain(g.managerPhone!);
  });
});
