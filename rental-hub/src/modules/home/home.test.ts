/** Trang chủ theo vai: số liệu lọc đúng phạm vi (Chủ nhà Bình Minh chỉ thấy tòa TD01) + render theo vai. */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { ReactElement } from "react";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import type { DB } from "@/db/client";
import type { SessionUser } from "@/core/auth/session";
import { buildings, investors, rooms } from "@/db/schema/core";
import { invoices } from "@/db/schema/billing";
import { logbookEntries } from "@/db/schema/logbook";

let current: SessionUser;
vi.mock("@/core/auth/session", async (orig) => {
  const mod = await orig<typeof import("@/core/auth/session")>();
  return { ...mod, getCurrentUser: async () => current, requireUser: async () => current };
});
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (url: string) => { throw new Error(`redirect:${url}`); },
}));

let db: DB;
let owner: SessionUser, admin: SessionUser, mgrAP: SessionUser, accountant: SessionUser, investorAP: SessionUser;
let bmIds: string[];
let apCodes: string[];
const TODAY = "2026-11-29";

beforeAll(async () => {
  db = await setupTestDb();
  owner = await userByEmail(DEMO.ownerBM);
  admin = await userByEmail(DEMO.admin);
  mgrAP = await userByEmail(DEMO.managerAP);
  accountant = await userByEmail(DEMO.accountant);
  investorAP = await userByEmail(DEMO.investorAP);
  const [bm] = await db.select().from(investors).where(eq(investors.code, "BM"));
  const blds = await db.select().from(buildings);
  bmIds = blds.filter((b) => b.investorId === bm.id).map((b) => b.id);
  apCodes = blds.filter((b) => b.investorId !== bm.id).map((b) => b.code);
}, 120_000);

describe("getHomeOverview — phạm vi", () => {
  it("Chủ nhà Bình Minh: số phòng / sự cố / nợ chỉ của tòa Bình Minh", async () => {
    const { getHomeOverview } = await import("./queries");
    const o = await getHomeOverview(owner, TODAY);
    expect(o.buildingIds.sort()).toEqual([...bmIds].sort());

    const rs = await db.select({ status: rooms.status, n: sql<number>`count(*)::int` }).from(rooms)
      .where(and(inArray(rooms.buildingId, bmIds), isNull(rooms.archivedAt))).groupBy(rooms.status);
    const vacant = rs.find((r) => r.status === "vacant")?.n ?? 0;
    expect(o.rooms.counts.vacant).toBe(vacant);
    expect(o.rooms.total).toBe(rs.reduce((s, r) => s + r.n, 0));
    expect(o.rooms.list.every((r) => bmIds.includes(r.buildingId))).toBe(true);
    expect(o.rooms.list.length).toBeLessThanOrEqual(5);

    const [iss] = await db.select({ n: sql<number>`count(*)::int` }).from(logbookEntries).where(and(
      inArray(logbookEntries.buildingId, bmIds), inArray(logbookEntries.status, ["open", "in_progress"]),
      sql`(${logbookEntries.refType} is null or ${logbookEntries.refType} <> 'logbook_entry')`));
    expect(o.issues.count).toBe(iss.n);

    const [debt] = await db.select({ d: sql<string>`coalesce(sum(${invoices.total} - ${invoices.paidAmount}), 0)` }).from(invoices)
      .where(and(inArray(invoices.buildingId, bmIds), inArray(invoices.status, ["issued", "partially_paid"])));
    expect(o.bills.debt).toBe(Number(debt.d));
    for (const x of [...o.issues.list, ...o.overdueList, ...o.moves.list]) expect(apCodes).not.toContain(x.buildingCode);
  });

  it("admin thấy nhiều hơn chủ nhà; kỳ bill = tháng trước", async () => {
    const { getHomeOverview } = await import("./queries");
    const [a, o] = await Promise.all([getHomeOverview(admin, TODAY), getHomeOverview(owner, TODAY)]);
    expect(a.rooms.total).toBeGreaterThan(o.rooms.total);
    expect(a.bills.debt).toBeGreaterThanOrEqual(o.bills.debt);
    expect(a.billPeriod).toBe("2026-10");
    const [unpaid] = await db.select({ n: sql<number>`count(*)::int` }).from(invoices)
      .where(and(eq(invoices.period, "2026-10"), inArray(invoices.status, ["issued", "partially_paid"])));
    expect(a.bills.unpaid).toBe(unpaid.n);
    const [all] = await db.select({ n: sql<number>`count(*)::int` }).from(invoices).where(ne(invoices.status, "void"));
    expect(all.n).toBeGreaterThan(0);
  });

  it("getHomeSales: chỉ người có quyền sale; chủ nhà → null", async () => {
    const { getHomeSales } = await import("./queries");
    expect(await getHomeSales(owner, TODAY)).toBeNull();
    const s = await getHomeSales(admin, TODAY);
    expect(s).not.toBeNull();
    expect(s!.held).toBeGreaterThanOrEqual(0);
  });
});

const render = async (el: Promise<unknown>) => renderToString((await el) as ReactElement);
const sp = (o: Record<string, string> = {}) => Promise.resolve(o);

describe("Trang chủ theo vai", () => {
  it("Chủ nhà: 4 ô số lớn + việc cần làm, KHÔNG có hàng Sale/Đầu tư, không lộ tòa An Phát", async () => {
    current = owner;
    const { default: Page } = await import("@/app/(app)/page");
    const html = await render(Page({ searchParams: sp() }));
    for (const s of ["Phòng trống", "Sự cố đang mở", "Khách vào / ra", "Bill · còn nợ", "Việc cần làm hôm nay"]) expect(html).toContain(s);
    expect(html).not.toContain("Sale · phòng giữ chỗ");
    expect(html).not.toContain("Đầu tư · dự án");
    expect(html).not.toContain("Xem chi tiết");
    for (const code of apCodes) expect(html).not.toContain(`${code} · P.`);
  });

  it("Admin: thêm hàng Sale + Đầu tư và khối chi tiết gập lại", async () => {
    current = admin;
    const { default: Page } = await import("@/app/(app)/page");
    const html = await render(Page({ searchParams: sp() }));
    for (const s of ["Phòng trống", "Sale · phòng giữ chỗ", "Sale · chốt tháng này", "Đầu tư · dự án", "Đầu tư · tổng vốn", "Xem chi tiết"]) expect(html).toContain(s);
  });

  it("Kế toán: có ô Bill, không có hàng Sale; Quản lý: có hàng Sale", async () => {
    const { default: Page } = await import("@/app/(app)/page");
    current = accountant;
    const acc = await render(Page({ searchParams: sp() }));
    expect(acc).toContain("Bill · còn nợ");
    expect(acc).not.toContain("Sale · phòng giữ chỗ");
    current = mgrAP;
    expect(await render(Page({ searchParams: sp() }))).toContain("Sale · phòng giữ chỗ");
  });

  it("Nhà đầu tư vào / → chuyển tới /investment", async () => {
    current = investorAP;
    const { default: Page } = await import("@/app/(app)/page");
    await expect(Page({ searchParams: sp() })).rejects.toThrow("redirect:/investment");
  });
});
