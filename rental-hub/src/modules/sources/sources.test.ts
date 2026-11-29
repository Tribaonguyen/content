/**
 * Test tích hợp module Nguồn nhà ngoài với CSDL demo (PGlite trong bộ nhớ).
 * Kịch bản: tạo đối tác → nhập (xem trước) → xác nhận → nhập lại không nhân đôi → đánh dấu tin vắng mặt →
 * phân quyền → tin mới xuất hiện trong kho bán của sale.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import type { DB } from "@/db/client";
import type { SessionUser } from "@/core/auth/session";
import { auditLogs } from "@/db/schema/core";
import { externalListings, externalPartners, importBatches, importRows } from "@/db/schema/sources";
import { BusinessError, ForbiddenError, NotFoundError } from "@/core/errors";
import { searchInventory } from "@/core/inventory";
import { parseDelimited } from "./parse-input";
import {
  cancelImportBatch, commitImportBatch, createImportBatch, createPartner, reanalyzeImportBatch, setListingPrice, setListingStatus,
  setPartnerArchived, updateImportRow, updateListing,
} from "./service";
import { getBatch, getListing, getSourcesWidget, listBatches, listListings, listPartners } from "./queries";
import { readWorkbook } from "./xlsx";
import { fetchGoogleSheetCsv } from "./fetch-sheet";
import { SHEET_A, SHEET_B, toTsv as tsv } from "./test-fixtures";

let db: DB;
let mgr: SessionUser;
let admin: SessionUser;
let sales: SessionUser;
let partnerId: string;

const gridA = () => parseDelimited(tsv(SHEET_A));

async function partnerListings(pid = partnerId) {
  return db.select().from(externalListings).where(eq(externalListings.partnerId, pid));
}

beforeAll(async () => {
  db = await setupTestDb();
  mgr = await userByEmail(DEMO.managerAP);
  admin = await userByEmail(DEMO.admin);
  sales = await userByEmail(DEMO.sales);
}, 120_000);

describe("Đối tác", () => {
  it("quản lý tạo đối tác; dữ liệu sai bị chặn", async () => {
    partnerId = await createPartner(mgr, {
      name: "Nhà Xinh Test (demo)", contactName: "Chị Dung", phone: "0900111222", sheetUrl: "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMn/edit",
      defaultCommissionText: "40–80% tháng đầu", defaultCommissionPct: "40", policyNote: "Bỏ cọc không chia",
    });
    const [p] = await db.select().from(externalPartners).where(eq(externalPartners.id, partnerId));
    expect(p).toMatchObject({ name: "Nhà Xinh Test (demo)", defaultCommissionPct: 40, createdBy: mgr.id });
    await expect(createPartner(mgr, { name: "", sheetUrl: "ftp://x" })).rejects.toThrow();
  });

  it("sale (không có source.manage) không tạo được đối tác / không đọc được danh sách", async () => {
    await expect(createPartner(sales, { name: "Hack" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listPartners(sales)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("Nhập dữ liệu: xem trước → xác nhận → nhập lại", () => {
  let batch1: string;

  it("tạo lần nhập xem trước: chưa ghi tin, có dòng + mapping", async () => {
    const { batchId, stats } = await createImportBatch(mgr, { partnerId, sourceType: "paste", sourceName: "Dán từ sheet", grid: gridA(), importDate: "2026-11-20" });
    batch1 = batchId;
    expect(stats).toMatchObject({ total: 6, create: 6, review: 0 });
    expect(await partnerListings()).toHaveLength(0);
    const v = await getBatch(mgr, batchId);
    expect(v?.batch.status).toBe("preview");
    expect(v?.rows).toHaveLength(6);
    expect(v?.meta.columns.map((c) => c.field)).toContain("code");
    expect(v?.meta.grid.length).toBe(SHEET_A.length);
  });

  it("DEMO.sales gọi service nhập → ForbiddenError", async () => {
    await expect(createImportBatch(sales, { partnerId, sourceType: "paste", grid: gridA() })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(commitImportBatch(sales, batch1)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(reanalyzeImportBatch(sales, batch1, {})).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getBatch(sales, batch1)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("xác nhận → tạo 6 tin đúng dữ liệu + audit", async () => {
    const rep = await commitImportBatch(mgr, batch1);
    expect(rep).toEqual({ created: 6, updated: 0, skipped: 0, review: 0, markedRented: 0 });
    const ls = await partnerListings();
    expect(ls).toHaveLength(6);
    const l501 = ls.find((l) => l.externalCode === "501")!;
    expect(l501).toMatchObject({
      dedupeKey: "12 3 xo viet nghe tinh#501", price: 3_800_000, districtOld: "Bình Thạnh", roomType: "studio", status: "soon",
      availableFrom: "2026-12-01", commissionText: "40–80%", commissionPct: 40, depositMonths: 1, contactNote: "0900111222 Dung",
      lastImportId: batch1, createdBy: mgr.id,
    });
    expect(l501.features).toMatchObject({ ev: "khong", pet: "khong", foreigner: "khong" });
    expect(l501.rawData).toMatchObject({ "MÃ PHÒNG": "501, G03" });
    const [b] = await db.select().from(importBatches).where(eq(importBatches.id, batch1));
    expect(b).toMatchObject({ status: "committed", createdCount: 6, updatedCount: 0 });
    const rows = await db.select().from(importRows).where(eq(importRows.batchId, batch1));
    expect(rows.every((r) => r.listingId)).toBe(true);
    const audit = await db.select().from(auditLogs).where(and(eq(auditLogs.entityType, "import_batch"), eq(auditLogs.entityId, batch1)));
    expect(audit[0]?.action).toBe("source.import.commit");
    // Xác nhận lần 2 bị chặn
    await expect(commitImportBatch(mgr, batch1)).rejects.toBeInstanceOf(BusinessError);
  });

  it("tin mới xuất hiện trong kho bán của sale (searchInventory)", async () => {
    const items = await searchInventory(sales, { source: "external", q: "xo viet nghe tinh 501" });
    const it501 = items.find((i) => i.code === "501" && i.partnerId === partnerId);
    expect(it501).toBeTruthy();
    expect(it501).toMatchObject({ price: 3_800_000, districtOld: "Bình Thạnh", availability: "soon", commissionPct: 40 });
  });

  it("nhập lại cùng dữ liệu → cập nhật, không nhân đôi", async () => {
    const g = gridA();
    g[2][3] = "3.900.000 đ"; // 501 + G03 tăng giá
    const { batchId, stats } = await createImportBatch(mgr, { partnerId, sourceType: "paste", grid: g, importDate: "2026-11-20" });
    expect(stats).toMatchObject({ total: 6, create: 0, update: 6 });
    const rep = await commitImportBatch(mgr, batchId);
    expect(rep).toMatchObject({ created: 0, updated: 6 });
    const ls = await partnerListings();
    expect(ls).toHaveLength(6);
    expect(ls.find((l) => l.externalCode === "G03")).toMatchObject({ price: 3_900_000, lastImportId: batchId });
  });

  it("tùy chọn 'tin vắng mặt → Đã cho thuê'", async () => {
    const g = gridA().filter((r) => r[2] !== "201"); // bỏ phòng 201 khỏi file
    const { batchId } = await createImportBatch(mgr, { partnerId, sourceType: "paste", grid: g, markMissingRented: true, importDate: "2026-11-20" });
    const rep = await commitImportBatch(mgr, batchId);
    expect(rep).toMatchObject({ updated: 5, markedRented: 1 });
    const ls = await partnerListings();
    expect(ls).toHaveLength(6);
    expect(ls.find((l) => l.externalCode === "201")?.status).toBe("rented");
    expect(ls.filter((l) => l.status !== "rented")).toHaveLength(5);
    // Tin đã cho thuê không còn trong kho bán
    const items = await searchInventory(sales, { source: "external", q: "xo viet nghe tinh" });
    expect(items.some((i) => i.code === "201" && i.partnerId === partnerId)).toBe(false);
  });

  it("đối tác khác: nhập cùng địa chỉ/mã vẫn là tin riêng (khóa theo đối tác)", async () => {
    const other = await createPartner(admin, { name: "Đối tác B (demo)" });
    const { batchId } = await createImportBatch(admin, { partnerId: other, sourceType: "paste", grid: gridA(), importDate: "2026-11-20" });
    expect((await commitImportBatch(admin, batchId)).created).toBe(6);
    expect(await partnerListings(other)).toHaveLength(6);
    expect(await partnerListings()).toHaveLength(6);
  });
});

describe("Xem trước: đổi mapping, sửa tay, phòng đang thuê, hủy", () => {
  let pid: string;
  let batchId: string;

  beforeAll(async () => {
    pid = await createPartner(mgr, { name: "Chuỗi CHDV Test (demo)" });
  });

  it("phân tích lại khi đổi mapping cột", async () => {
    const grid = [
      ["Khu", "Nhà", "Phòng số", "Tiền", "Kiểu phòng"],
      ["Gò Vấp", "9 Nguyễn Văn Bảo", "P5", "3tr2", "phòng trọ"],
      ["Gò Vấp", "9 Nguyễn Văn Bảo", "P8", "", "phòng trọ"],
    ];
    ({ batchId } = await createImportBatch(mgr, { partnerId: pid, sourceType: "csv", sourceName: "nha-tro.csv", grid }));
    let v = (await getBatch(mgr, batchId))!;
    expect(v.rows.every((r) => r.action === "review")).toBe(true);
    const stats = await reanalyzeImportBatch(mgr, batchId, { mapping: { "1": "address", "3": "price" } });
    expect(stats).toMatchObject({ create: 1, review: 1 });
    v = (await getBatch(mgr, batchId))!;
    expect(v.meta.overrides).toEqual({ "1": "address", "3": "price" });
    expect(v.rows.find((r) => r.listing.externalCode === "P5")?.listing.price).toBe(3_200_000);
  });

  it("sửa nhanh giá dòng thiếu giá → hết cảnh báo; giữ khi phân tích lại", async () => {
    let v = (await getBatch(mgr, batchId))!;
    const p8 = v.rows.find((r) => r.listing.externalCode === "P8")!;
    expect(p8.issues).toContain("Thiếu giá");
    const res = await updateImportRow(mgr, p8.id, { price: "3tr5" });
    expect(res).toMatchObject({ action: "create", issues: [] });
    await reanalyzeImportBatch(mgr, batchId, { defaultRoomType: "phong_tro" });
    v = (await getBatch(mgr, batchId))!;
    expect(v.rows.find((r) => r.listing.externalCode === "P8")).toMatchObject({ action: "create", listing: expect.objectContaining({ price: 3_500_000 }) });
    expect(v.batch).toMatchObject({ createdCount: 2, reviewCount: 0 });
    await expect(updateImportRow(mgr, p8.id, { price: "abc" })).rejects.toThrow();
  });

  it("hủy lần nhập → không xác nhận được nữa", async () => {
    await cancelImportBatch(mgr, batchId);
    await expect(commitImportBatch(mgr, batchId)).rejects.toBeInstanceOf(BusinessError);
    expect(await partnerListings(pid)).toHaveLength(0);
  });

  it("phòng 'Đang thuê' mặc định bỏ qua; nhập lại khi tin đã có → cập nhật thành Đã cho thuê", async () => {
    const g = SHEET_B.map((r) => [...r]);
    g[5][8] = "Trống"; // lần 1: 105 còn trống
    const first = await createImportBatch(mgr, { partnerId: pid, sourceType: "xlsx", grid: g, importDate: "2026-11-20" });
    expect((await commitImportBatch(mgr, first.batchId)).created).toBe(4);
    const second = await createImportBatch(mgr, { partnerId: pid, sourceType: "xlsx", grid: SHEET_B, importDate: "2026-11-20" });
    const v = (await getBatch(mgr, second.batchId))!;
    expect(v.rows.find((r) => r.listing.externalCode === "105")?.action).toBe("update");
    await commitImportBatch(mgr, second.batchId);
    const ls = await partnerListings(pid);
    expect(ls.find((l) => l.externalCode === "105")).toMatchObject({ status: "rented", price: 5_600_000 });
    expect(ls.find((l) => l.externalCode === "106")).toMatchObject({ price: 5_800_000, districtOld: "Bình Chánh", contactNote: "0900123002" });
  });

  it("đối tác lưu trữ → không nhập được; tin không còn trong kho bán", async () => {
    await setPartnerArchived(mgr, pid, true);
    await expect(createImportBatch(mgr, { partnerId: pid, sourceType: "paste", grid: gridA() })).rejects.toBeInstanceOf(BusinessError);
    const items = await searchInventory(sales, { source: "external" });
    expect(items.some((i) => i.partnerId === pid)).toBe(false);
    await setPartnerArchived(mgr, pid, false);
  });
});

describe("Sửa tin & truy vấn", () => {
  it("đổi giá / trạng thái nhanh + sửa đầy đủ (ghi audit)", async () => {
    const [l] = (await partnerListings()).filter((x) => x.externalCode === "302");
    expect(await setListingPrice(mgr, l.id, "6tr2")).toBe(6_200_000);
    await setListingStatus(mgr, l.id, "inactive");
    let [after] = await db.select().from(externalListings).where(eq(externalListings.id, l.id));
    expect(after).toMatchObject({ price: 6_200_000, status: "inactive" });
    await updateListing(mgr, l.id, {
      externalCode: "302", address: after.address ?? "", districtOld: "q.bt", propertyType: "chdv", roomType: "1pn", price: "6.300.000",
      status: "soon", availableFrom: "2026-12-20", areaM2: "28", features: { window: "troi", balcony: "co", pet: "bogus" }, marketZone: "Bình Thạnh – Hàng Xanh",
    });
    [after] = await db.select().from(externalListings).where(eq(externalListings.id, l.id));
    expect(after).toMatchObject({ price: 6_300_000, status: "soon", availableFrom: "2026-12-20", districtOld: "Bình Thạnh", areaM2: 28, marketZone: "Bình Thạnh – Hàng Xanh" });
    expect(after.features).toEqual({ window: "troi", balcony: "co" });
    expect(after.dedupeKey).toBe(l.dedupeKey);
    const audits = await db.select().from(auditLogs).where(eq(auditLogs.entityId, l.id));
    expect(audits.map((a) => a.action)).toEqual(expect.arrayContaining(["source.listing.price", "source.listing.status", "source.listing.update"]));
    await expect(setListingPrice(sales, l.id, "1tr")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setListingStatus(mgr, "00000000-0000-0000-0000-000000000000", "rented")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("danh sách đối tác (số đếm, lần nhập gần nhất), tin (lọc không dấu), lịch sử nhập, widget", async () => {
    const partners = await listPartners(mgr);
    const p = partners.find((x) => x.id === partnerId)!;
    expect(p.stats).toMatchObject({ total: 6, rented: 1 });
    expect(p.lastImportAt).toBeInstanceOf(Date);
    expect(p.stale).toBe(false);
    const res = await listListings(mgr, { q: "bui dinh tuy", district: "BT", partnerId });
    expect(res.rows.map((r) => r.externalCode).sort()).toEqual(["401", "G01"]);
    const priced = await listListings(mgr, { partnerId, priceMin: 5_000_000, status: "active" });
    expect(priced.rows.every((r) => r.price >= 5_000_000 && (r.status === "available" || r.status === "soon"))).toBe(true);
    const hist = await listBatches(mgr, { partnerId });
    expect(hist.length).toBeGreaterThanOrEqual(3);
    expect(hist[0]).toMatchObject({ partnerName: "Nhà Xinh Test (demo)", status: "committed" });
    const w = await getSourcesWidget(mgr);
    expect(w.partners).toBeGreaterThanOrEqual(4);
    expect(w.available + w.soon).toBeGreaterThan(0);
    const detail = await getListing(mgr, (await partnerListings())[0].id);
    expect(detail?.partner.id).toBe(partnerId);
    expect(detail?.lastBatch?.id).toBeTruthy();
    expect(await getListing(mgr, "khong-phai-uuid")).toBeNull();
  });
});

describe("Đọc .xlsx và link Google Sheet", () => {
  it("exceljs: nhiều tab, ô gộp, link ảnh, ngày", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Bình Thạnh");
    ws.addRow(["Quận", "Địa chỉ", "Mã phòng", "Giá", "Loại", "Thời gian", "Hình ảnh"]);
    ws.addRow(["Bình Thạnh", "12/3 Xô Viết Nghệ Tĩnh", "501", 3800000, "studio", new Date(Date.UTC(2026, 11, 1)), { text: "Bấm để xem", hyperlink: "https://photos.example.com/a" }]);
    ws.addRow(["", "", "502", 3900000, "studio", "trống sẵn", ""]);
    ws.mergeCells("A2:A3");
    ws.mergeCells("B2:B3");
    wb.addWorksheet("Trống");
    const buf = await wb.xlsx.writeBuffer();
    const sheets = await readWorkbook(new Uint8Array(buf as ArrayBuffer));
    expect(sheets.map((s) => s.name)).toEqual(["Bình Thạnh", "Trống"]);
    const g = sheets[0].grid;
    expect(g[1]).toEqual(["Bình Thạnh", "12/3 Xô Viết Nghệ Tĩnh", "501", "3800000", "studio", "01/12/2026", "Bấm để xem https://photos.example.com/a"]);
    expect(g[2][0]).toBe("Bình Thạnh"); // ô gộp
    await expect(readWorkbook(new TextEncoder().encode("not a zip"))).rejects.toBeInstanceOf(BusinessError);
  });

  it("Google Sheet: sheet chưa công khai → báo thân thiện; CSV → nội dung; quá 5MB → chặn", async () => {
    const link = "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/edit#gid=5";
    const html = async () => new Response("<html>login</html>", { status: 200, headers: { "content-type": "text/html" } });
    await expect(fetchGoogleSheetCsv(link, { fetchImpl: html as typeof fetch })).rejects.toThrow(/Bất kỳ ai có đường liên kết/);
    let calledUrl = "";
    const csv = async (u: string | URL | Request) => { calledUrl = String(u); return new Response("﻿Quận,Giá\nBT,3tr8", { status: 200, headers: { "content-type": "text/csv" } }); };
    const r = await fetchGoogleSheetCsv(link, { fetchImpl: csv as typeof fetch });
    expect(r.text).toBe("Quận,Giá\nBT,3tr8");
    expect(calledUrl).toBe("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/export?format=csv&gid=5");
    const big = async () => new Response("x".repeat(2000), { status: 200, headers: { "content-type": "text/csv" } });
    await expect(fetchGoogleSheetCsv(link, { fetchImpl: big as typeof fetch, maxBytes: 1000 })).rejects.toThrow(/quá lớn/);
    await expect(fetchGoogleSheetCsv("https://example.com/x")).rejects.toBeInstanceOf(BusinessError);
  });
});
