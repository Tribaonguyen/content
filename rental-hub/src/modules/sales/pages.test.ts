/**
 * Kiểm thử "khói" các trang /sales/** và trang công khai /s/[token] (giả lập phiên, không cần next dev).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import { leads } from "@/db/schema/sales";
import type { SessionUser } from "@/core/auth/session";
import { searchInventory } from "@/core/inventory";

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

const { default: Dashboard } = await import("@/app/(app)/sales/page");
const { default: Inventory } = await import("@/app/(app)/sales/inventory/page");
const { default: ItemPage } = await import("@/app/(app)/sales/inventory/[kind]/[id]/page");
const { default: Leads } = await import("@/app/(app)/sales/leads/page");
const { default: NewLead } = await import("@/app/(app)/sales/leads/new/page");
const { default: LeadPage } = await import("@/app/(app)/sales/leads/[id]/page");
const { default: Viewings } = await import("@/app/(app)/sales/viewings/page");
const { default: Deals } = await import("@/app/(app)/sales/deals/page");
const { default: PublicPage } = await import("@/app/s/[token]/page");
const { createShareCollection } = await import("./service");
const { RoomSalesSection, SalesMonthWidget } = await import("./components/sections");

const sp = (o: Record<string, string | string[]> = {}) => ({ searchParams: Promise.resolve(o) });
const html = (el: unknown) => renderToStaticMarkup(el as ReactElement);

let sales: SessionUser, sales2: SessionUser, managerAP: SessionUser, managerBM: SessionUser, accountant: SessionUser, technician: SessionUser;
let leadId: Record<string, string>;

beforeAll(async () => {
  const db = await setupTestDb();
  [sales, sales2, managerAP, managerBM, accountant, technician] = await Promise.all([
    userByEmail(DEMO.sales), userByEmail(DEMO.sales2), userByEmail(DEMO.managerAP), userByEmail(DEMO.managerBM), userByEmail(DEMO.accountant), userByEmail(DEMO.technician),
  ]);
  leadId = Object.fromEntries((await db.select().from(leads)).map((l) => [l.fullName, l.id]));
}, 120_000);

describe("Trang sale (nội bộ)", () => {
  it("/sales (tab Khách): việc hôm nay, khách theo giai đoạn, nút khách mới, menu ⋯", async () => {
    session.user = sales;
    const out = html(await Dashboard(sp()));
    expect(out).toContain("Khách theo giai đoạn");
    expect(out).toContain("Việc hôm nay");
    expect(out).toContain("/sales/deals");
    expect(out).toContain("Phạm Minh Khoa");
    expect(out).not.toContain("Nguyễn Hoàng Long"); // khách của sales2
    expect(out).toContain("/sales/leads/new");
    session.user = managerAP;
    expect(html(await Dashboard(sp({ sale: "all" })))).toContain("Nguyễn Hoàng Long");
    session.user = technician;
    await expect(Dashboard(sp())).rejects.toThrow("REDIRECT_DENIED");
  });

  it("/sales/inventory: lọc trên URL, nhãn nguồn, giữ chỗ, hoa hồng; không lộ giá sàn trong danh sách", async () => {
    session.user = sales;
    const out = html(await Inventory(sp({ source: "external", d: "Quận 3", pmax: "10tr5" })));
    expect(out).toContain("Kho phòng bán");
    expect(out).toContain("Nguồn ngoài");
    expect(out).toContain("Đang giữ bởi Trần Thu Sương");
    expect(out).toContain("HH ~");
    expect(out).not.toContain("Bình Thạnh</a>");
    const empty = html(await Inventory(sp({ pmax: "1tr" })));
    expect(empty).toContain("Không có phòng phù hợp");
  });

  it("/sales/inventory/[kind]/[id]: chi tiết đầy đủ; giá sàn chỉ với lead.view_all; ngoài phạm vi → 404", async () => {
    const room = (await searchInventory(managerAP, { source: "internal", q: "Gò Vấp" }))[0];
    session.user = sales;
    const props = { params: Promise.resolve({ kind: "room", id: room.id }), ...sp() };
    const out = html(await ItemPage(props));
    expect(out).toContain("Địa chỉ chính xác");
    expect(out).toContain("Chính sách sale");
    expect(out).toContain("Giữ chỗ");
    expect(out).toContain("Ghi nhận chốt");
    expect(out).not.toContain("Giá sàn");
    session.user = managerAP;
    expect(html(await ItemPage({ params: Promise.resolve({ kind: "room", id: room.id }), ...sp() }))).toContain("Giá sàn");
    session.user = managerBM;
    await expect(ItemPage({ params: Promise.resolve({ kind: "room", id: room.id }), ...sp() })).rejects.toThrow("NOT_FOUND");
    await expect(ItemPage({ params: Promise.resolve({ kind: "abc", id: room.id }), ...sp() })).rejects.toThrow("NOT_FOUND");
  });

  it("/sales/leads: lọc, tab khách chưa có người nhận, che SĐT", async () => {
    session.user = sales2;
    const out = html(await Leads(sp()));
    expect(out).toContain("Nguyễn Hoàng Long");
    expect(out).not.toContain("Phạm Minh Khoa");
    const pool = html(await Leads(sp({ tab: "pool" })));
    expect(pool).toContain("Nhận khách");
    expect(pool).not.toContain("0900456005"); // SĐT khách pool bị che
    expect(html(await Leads(sp({ q: "0900456003" })))).toContain("Nguyễn Hoàng Long");
    session.user = sales;
    expect(html(await NewLead())).toContain("Tiêu chí BẮT BUỘC");
  });

  it("/sales/leads/[id]: hồ sơ, gợi ý phòng, dòng thời gian; lead sale khác → 404", async () => {
    session.user = sales;
    const out = html(await LeadPage({ params: Promise.resolve({ id: leadId["Lê Thảo Vy"] }), ...sp() }));
    expect(out).toContain("Gợi ý phòng");
    expect(out).toContain("Dòng thời gian chăm sóc");
    expect(out).toContain("0900456002");
    expect(out).toContain("Gọi");
    await expect(LeadPage({ params: Promise.resolve({ id: leadId["Nguyễn Hoàng Long"] }), ...sp() })).rejects.toThrow("NOT_FOUND");
    await expect(LeadPage({ params: Promise.resolve({ id: "xyz" }), ...sp() })).rejects.toThrow("NOT_FOUND");
    session.user = managerAP;
    expect(html(await LeadPage({ params: Promise.resolve({ id: leadId["Nguyễn Hoàng Long"] }), ...sp() }))).toContain("Chuyển cho sale khác");
  });

  it("/sales/viewings & /sales/deals", async () => {
    session.user = sales;
    expect(html(await Viewings(sp()))).toContain("Lịch xem phòng");
    const past = html(await Viewings(sp({ when: "past" })));
    expect(past).toContain("Thích ban công");
    const deals = html(await Deals(sp({ month: "all" })));
    expect(deals).toContain("Chốt &amp; hoa hồng");
    expect(deals).toContain("Hoa hồng dự kiến");
    session.user = accountant;
    expect(html(await Deals(sp({ month: "all" })))).toContain("Ngô Gia Bán");
  });

  it("khối tổng quan & khối trang phòng", async () => {
    session.user = sales;
    expect(html(await SalesMonthWidget({ user: sales }))).toContain("Khách theo giai đoạn");
    const room = (await searchInventory(managerAP, { source: "internal", q: "Gò Vấp" }))[0];
    expect(html(await RoomSalesSection({ user: managerAP, roomId: room.id, buildingId: room.buildingId! }))).toContain("Lý do khách từ chối");
    expect(await RoomSalesSection({ user: managerBM, roomId: room.id, buildingId: room.buildingId! })).toBeNull();
  });
});

describe("Trang công khai /s/[token]", () => {
  it("hiển thị lời nhắn, sale, phòng (chỉ địa chỉ gần đúng), nút đặt lịch; không lộ dữ liệu nội bộ", async () => {
    const items = await searchInventory(sales, { districts: ["Bình Thạnh"] });
    const picked = items.slice(0, 4);
    const r = await createShareCollection(sales, { leadId: leadId["Lê Thảo Vy"], title: "Phòng đẹp Bình Thạnh", message: "Chị Vy xem giúp em nhé", items: picked.map((i) => ({ kind: i.kind, id: i.id })) });
    const out = html(await PublicPage({ params: Promise.resolve({ token: r.token }) }));
    expect(out).toContain("Phòng đẹp Bình Thạnh");
    expect(out).toContain("Chị Vy xem giúp em nhé");
    expect(out).toContain("Ngô Gia Bán");
    expect(out).toContain("Đặt lịch xem");
    for (const it of picked) {
      expect(out).toContain(it.addressApprox);
      if (it.addressFull) expect(out).not.toContain(it.addressFull);
      if (it.contactNote) expect(out).not.toContain(it.contactNote);
      if (it.salesNote) expect(out).not.toContain(it.salesNote);
      if (it.partnerName) expect(out).not.toContain(it.partnerName);
      if (it.commissionText) expect(out).not.toContain(it.commissionText);
      if (it.buildingName) expect(out).not.toContain(it.buildingName);
    }
    expect(out).not.toContain("Đang giữ");
    expect(html(await PublicPage({ params: Promise.resolve({ token: "token-khong-ton-tai-token-khong-ton-tai" }) }))).toContain("Link không tồn tại");
  });
});
