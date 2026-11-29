/**
 * Smoke test end-to-end các trang module Nguồn nhà ngoài & Thị trường (session giả lập, CSDL demo thật):
 * thêm đối tác → nhập (xem trước) → trang xem trước → xác nhận → danh sách tin → sửa tin → /market.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { ReactElement } from "react";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import type { SessionUser } from "@/core/auth/session";
import { commitImportBatch, createImportBatch, createPartner } from "./service";
import { getBatch } from "./queries";
import { SHEET_A, SHEET_C } from "./test-fixtures";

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
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const sp = (o: Record<string, string> = {}) => Promise.resolve(o);
const params = <T,>(o: T) => Promise.resolve(o);
const render = async (el: unknown) => renderToString((await el) as ReactElement);
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

let partnerId = "";
let batchId = "";
let previewBatchId = "";

beforeAll(async () => {
  await setupTestDb();
  current = await userByEmail(DEMO.managerAP);
  partnerId = await createPartner(current, { name: "Nhà Xinh Trang (demo)", contactName: "Chị Dung", phone: "0900111222", defaultCommissionText: "40–80%" });
  ({ batchId } = await createImportBatch(current, { partnerId, sourceType: "paste", grid: SHEET_A, importDate: "2026-11-20" }));
  ({ batchId: previewBatchId } = await createImportBatch(current, { partnerId, sourceType: "csv", sourceName: "kieu-c.csv", grid: SHEET_C, importDate: "2026-03-20" }));
}, 120_000);

describe("trang /sources", () => {
  it("tab đối tác: số đếm + cảnh báo chưa nhập", async () => {
    const { default: Page } = await import("@/app/(app)/sources/page");
    const t = text(await render(Page({ searchParams: sp() })));
    expect(t).toContain("Nguồn nhà ngoài");
    expect(t).toContain("Nhà Xinh Trang (demo)");
    expect(t).toContain("Nhà Xinh Bình Thạnh (demo)"); // đối tác seed
    expect(t).toContain("Chưa nhập lần nào");
  });

  it("trang nhập: form 3 cách + chọn sẵn đối tác", async () => {
    const { default: Page } = await import("@/app/(app)/sources/import/page");
    const html = await render(Page({ searchParams: sp({ partnerId }) }));
    expect(text(html)).toContain("Dán từ Google Sheet / Excel");
    expect(text(html)).toContain("Link Google Sheet");
    expect(html).toContain(`value="${partnerId}" selected`);
  });

  it("xem trước: bộ đếm, mapping, dòng tách mã, chính sách", async () => {
    const { default: Page } = await import("@/app/(app)/sources/import/[batchId]/page");
    const t = text(await render(Page({ params: params({ batchId }), searchParams: sp() })));
    expect(t).toContain("Xem trước lần nhập");
    expect(t).toContain("Xác nhận nhập 6 tin");
    expect(t).toContain("Mapping cột");
    expect(t).toContain("G03");
    expect(t).toContain("HH 40–80%");
    expect(t).toContain("Dữ liệu gốc");
    const review = text(await render(Page({ params: params({ batchId: previewBatchId }), searchParams: sp({ show: "review" }) })));
    expect(review).toContain("Loại phòng không rõ");
    expect(review).toContain("Sửa nhanh");
  });

  it("xác nhận → trang lần nhập + danh sách tin + chi tiết tin", async () => {
    await commitImportBatch(current, batchId);
    const { default: BatchPage } = await import("@/app/(app)/sources/import/[batchId]/page");
    expect(text(await render(BatchPage({ params: params({ batchId }), searchParams: sp() })))).toContain("Đã nhập lúc");

    const { default: Page } = await import("@/app/(app)/sources/page");
    const t = text(await render(Page({ searchParams: sp({ tab: "listings", partnerId, q: "xo viet" }) })));
    expect(t).toContain("4 tin");
    expect(t).toContain("12/3 Xô Viết Nghệ Tĩnh, Bình Thạnh");
    const hist = text(await render(Page({ searchParams: sp({ tab: "imports" }) })));
    expect(hist).toContain("Nhà Xinh Trang (demo)");
    expect(hist).toContain("Đã nhập");

    const v = (await getBatch(current, batchId))!;
    const listingId = v.rows.find((r) => r.listing.externalCode === "501")!.listingId!;
    const { default: ListingPage } = await import("@/app/(app)/sources/listings/[id]/page");
    const lt = text(await render(ListingPage({ params: params({ id: listingId }) })));
    expect(lt).toContain("501");
    expect(lt).toContain("Dòng gốc trong file");
    expect(lt).toContain("12 3 xo viet nghe tinh#501");
  });

  it("trang đối tác + thêm đối tác", async () => {
    const { default: Page } = await import("@/app/(app)/sources/partners/[id]/page");
    const t = text(await render(Page({ params: params({ id: partnerId }), searchParams: sp() })));
    expect(t).toContain("Nhà Xinh Trang (demo)");
    expect(t).toContain("Tin đang bán");
    expect(t).toContain("Lưu trữ đối tác");
    await expect(Page({ params: params({ id: "00000000-0000-0000-0000-000000000000" }), searchParams: sp() })).rejects.toThrow("NOT_FOUND");
    const { default: NewPage } = await import("@/app/(app)/sources/partners/new/page");
    expect(text(await render(NewPage()))).toContain("Thêm đối tác nguồn nhà");
  });

  it("widget tổng quan", async () => {
    const { SourcesWidget } = await import("./components/SourcesWidget");
    const t = text(await render(SourcesWidget({ user: current })));
    expect(t).toContain("Tin trống");
    expect(t).toContain("Đối tác");
  });

  it("sale không vào được /sources", async () => {
    current = await userByEmail(DEMO.sales);
    const { default: Page } = await import("@/app/(app)/sources/page");
    await expect(Page({ searchParams: sp() })).rejects.toThrow("denied:source.manage");
    current = await userByEmail(DEMO.managerAP);
  });
});

describe("trang /market", () => {
  it("bảng theo quận + định giá nhanh", async () => {
    current = await userByEmail(DEMO.admin);
    const { default: Page } = await import("@/app/(app)/market/page");
    const t = text(await render(Page({ searchParams: sp({ varea: "Bình Thạnh", vtype: "studio", vm2: "25" }) })));
    expect(t).toContain("Giá CHỐT");
    expect(t).toContain("Giá RAO");
    expect(t).toContain("Định giá nhanh");
    expect(t).toMatch(/Dựa trên \d+/);
    expect(t).toContain("Bình Thạnh");
  });

  it("sale (market.view) thấy nhóm ít HĐ bị ẩn; xem theo khu vực", async () => {
    current = await userByEmail(DEMO.sales);
    const { default: Page } = await import("@/app/(app)/market/page");
    const t = text(await render(Page({ searchParams: sp() })));
    expect(t).toContain("Chưa đủ dữ liệu (< 3 HĐ)");
    // Nhóm bị ẩn giá chốt: không lộ % chênh lệch (suy ngược được giá chốt)
    expect(t).not.toContain("-24,2%");
    const z = text(await render(Page({ searchParams: sp({ by: "zone" }) })));
    expect(z).toContain("Khu vực thị trường");
    current = await userByEmail(DEMO.technician);
    await expect(Page({ searchParams: sp() })).rejects.toThrow("denied:market.view");
  });
});
