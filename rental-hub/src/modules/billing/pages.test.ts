/** Smoke test: các trang của module render được (session được giả lập, dữ liệu demo thật). */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { ReactElement } from "react";
import { and, eq, ne } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import type { SessionUser } from "@/core/auth/session";
import { buildings } from "@/db/schema/core";
import { invoices } from "@/db/schema/billing";

let current: SessionUser;
vi.mock("@/core/auth/session", async (orig) => {
  const mod = await orig<typeof import("@/core/auth/session")>();
  return {
    ...mod,
    getCurrentUser: async () => current,
    requireUser: async () => current,
    requirePermission: async (p: Parameters<typeof mod.can>[1]) => {
      if (!mod.can(current, p)) throw new Error(`denied:${p}`);
      return current;
    },
  };
});

let gvId = "";
let invoiceId = "";
beforeAll(async () => {
  const db = await setupTestDb();
  const [gv] = await db.select().from(buildings).where(eq(buildings.code, "GV01"));
  gvId = gv.id;
  const [inv] = await db.select().from(invoices).where(and(eq(invoices.buildingId, gv.id), ne(invoices.status, "paid"))).limit(1);
  invoiceId = inv.id;
  current = await userByEmail(DEMO.managerAP);
}, 120_000);

const sp = (o: Record<string, string> = {}) => Promise.resolve(o);
const render = async (el: Promise<unknown>) => renderToString((await el) as ReactElement);

describe("trang billing render được", () => {
  it("/billing", async () => {
    const { default: Page } = await import("@/app/(app)/billing/page");
    const html = await render(Page({ searchParams: sp({ buildingId: gvId, period: "2026-10" }) }));
    expect(html).toContain("Ghi chỉ số");
    expect(html).toContain("Lập hóa đơn");
    expect(html).toContain("Thu tiền");
    expect(html).toContain("Công nợ quá hạn");
  });

  it("/billing/readings (T11 chưa ghi)", async () => {
    const { default: Page } = await import("@/app/(app)/billing/readings/page");
    const html = await render(Page({ searchParams: sp({ buildingId: gvId, period: "2026-11" }) }));
    expect(html).toContain("Chỉ số mới");
    expect(html).toContain('inputMode="decimal"');
    expect(html).toContain('enterKeyHint="next"');
  });

  it("/billing/services (sửa)", async () => {
    const { default: Page } = await import("@/app/(app)/billing/services/page");
    const html = await render(Page({ searchParams: sp({ buildingId: gvId, edit: "new" }) }));
    expect(html).toContain("Thêm dịch vụ");
    expect(html).toContain("chỉ áp dụng cho hóa đơn lập sau");
  });

  it("/invoices", async () => {
    const { default: Page } = await import("@/app/(app)/invoices/page");
    const html = await render(Page({ searchParams: sp({ status: "overdue" }) }));
    expect(html).toContain("Hóa đơn &amp; công nợ");
    expect(html).toContain("Quá hạn");
  });

  it("/invoices/[id]", async () => {
    const { default: Page } = await import("@/app/(app)/invoices/[id]/page");
    const html = await render(Page({ params: Promise.resolve({ id: invoiceId }) }));
    expect(html).toContain("Ghi nhận thu tiền");
    expect(html).toContain("Sao chép tin nhắn nhắc phí");
    expect(html).toContain("Bằng chữ");
  });

  it("/print/invoices/[id] có VietQR", async () => {
    const { default: Page } = await import("@/app/print/invoices/[id]/page");
    const html = await render(Page({ params: Promise.resolve({ id: invoiceId }), searchParams: sp() }));
    expect(html).toContain("<svg");
    expect(html).toContain("Quét VietQR");
    expect(html).toContain("0071000123456");
  });

  it("id ngoài phạm vi → notFound", async () => {
    current = await userByEmail(DEMO.managerBM);
    const { default: Page } = await import("@/app/(app)/invoices/[id]/page");
    await expect(Page({ params: Promise.resolve({ id: invoiceId }) })).rejects.toThrow();
    current = await userByEmail(DEMO.managerAP);
  });

  it("CSV export: BOM + phạm vi", async () => {
    const { GET } = await import("@/app/api/invoices/export/route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest(`http://x/api/invoices/export?buildingId=${gvId}&period=2026-10`));
    expect(res.status).toBe(200);
    const buf = new Uint8Array(await res.arrayBuffer());
    expect([...buf.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(buf);
    expect(text).toContain("Mã hóa đơn");
    expect(text).toContain("HD-GV01-202610-");
    current = await userByEmail(DEMO.managerBM);
    expect((await GET(new NextRequest(`http://x/api/invoices/export?buildingId=${gvId}`))).status).toBe(404);
    current = await userByEmail(DEMO.technician);
    expect((await GET(new NextRequest(`http://x/api/invoices/export`))).status).toBe(403);
    current = await userByEmail(DEMO.managerAP);
  });
});
