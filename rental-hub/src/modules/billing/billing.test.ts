/**
 * Test tích hợp module Chỉ số & Hóa đơn với CSDL demo (PGlite trong bộ nhớ).
 * Kịch bản: ghi chỉ số T11/2026 tòa GV01 → lập hóa đơn (idempotent) → phát hành → thu tiền → phân quyền.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { and, eq, like, ne } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import type { DB } from "@/db/client";
import type { SessionUser } from "@/core/auth/session";
import { auditLogs, buildings } from "@/db/schema/core";
import { invoiceItems, invoices, meterReadings, payments, services } from "@/db/schema/billing";
import { logbookEntries } from "@/db/schema/logbook";
import { ForbiddenError, NotFoundError } from "@/core/errors";
import { todayISO } from "@/core/format";
import {
  addInvoiceLine, generateInvoices, issueAllDrafts, issueInvoice, recordPayment, saveReadings, saveService, voidInvoice,
  FieldsError,
} from "./service";
import {
  getBillingOverview, getCollectionWidget, getInvoiceDetail, getReadingsGrid, getRoomBilling, listInvoices,
  listInvoicesForExport, listOverdue, listServices,
} from "./queries";

const PERIOD = "2026-11";

let db: DB;
let mgr: SessionUser;
let gv: typeof buildings.$inferSelect;
let td: typeof buildings.$inferSelect;

async function periodInvoices(buildingId: string) {
  return db.select().from(invoices).where(and(eq(invoices.buildingId, buildingId), eq(invoices.period, PERIOD), ne(invoices.status, "void")));
}

beforeAll(async () => {
  db = await setupTestDb();
  mgr = await userByEmail(DEMO.managerAP);
  const bs = await db.select().from(buildings);
  gv = bs.find((b) => b.code === "GV01")!;
  td = bs.find((b) => b.code === "TD01")!;
}, 120_000);

describe("Ghi chỉ số → lập hóa đơn → phát hành → thu tiền (GV01, T11/2026)", () => {
  let invoiceIds: string[] = [];

  it("lưới chỉ số: chỉ số cũ lấy từ T10, chưa phòng nào ghi", async () => {
    const grid = await getReadingsGrid(mgr, gv.id, PERIOD);
    expect(grid).not.toBeNull();
    expect(grid!.total).toBeGreaterThan(10);
    expect(grid!.done).toBe(0);
    for (const r of grid!.rooms) {
      for (const l of r.lines) {
        expect(l.previousLocked).toBe(true);
        expect(l.previous).not.toBeNull();
        expect(l.current).toBeNull();
      }
    }
    // GV01: chỉ điện là metered (nước theo người)
    expect(new Set(grid!.rooms.flatMap((r) => r.lines.map((l) => l.serviceName)))).toEqual(new Set(["Tiền điện"]));
  });

  it("từ chối chỉ số mới < cũ và không lưu gì", async () => {
    const grid = (await getReadingsGrid(mgr, gv.id, PERIOD))!;
    const r = grid.rooms[0];
    const l = r.lines[0];
    await expect(saveReadings(mgr, {
      buildingId: gv.id, period: PERIOD,
      entries: [{ roomId: r.roomId, serviceId: l.serviceId, current: String(l.previous! - 1) }],
    })).rejects.toBeInstanceOf(FieldsError);
    const rows = await db.select().from(meterReadings).where(and(eq(meterReadings.buildingId, gv.id), eq(meterReadings.period, PERIOD)));
    expect(rows).toHaveLength(0);
  });

  it("không ghi được chỉ số cho phòng ngoài tòa / user ngoài phạm vi", async () => {
    const tdGrid = (await getReadingsGrid(await userByEmail(DEMO.admin), td.id, PERIOD))!;
    const foreign = tdGrid.rooms[0];
    await expect(saveReadings(mgr, {
      buildingId: gv.id, period: PERIOD,
      entries: [{ roomId: foreign.roomId, serviceId: foreign.lines[0].serviceId, current: "99999" }],
    })).rejects.toBeInstanceOf(FieldsError);
    await expect(saveReadings(await userByEmail(DEMO.managerBM), { buildingId: gv.id, period: PERIOD, entries: [] }))
      .rejects.toBeInstanceOf(ForbiddenError);
    await expect(saveReadings(await userByEmail(DEMO.investorAP), { buildingId: gv.id, period: PERIOD, entries: [] }))
      .rejects.toBeInstanceOf(ForbiddenError);
  });

  it("ghi chỉ số (trừ 1 phòng) → lập hóa đơn báo thiếu chỉ số đúng phòng đó", async () => {
    const tech = await userByEmail(DEMO.technician);
    const grid = (await getReadingsGrid(tech, gv.id, PERIOD))!;
    const [skip, ...rest] = grid.rooms;
    const res = await saveReadings(tech, {
      buildingId: gv.id, period: PERIOD,
      entries: rest.flatMap((r) => r.lines.map((l) => ({ roomId: r.roomId, serviceId: l.serviceId, current: String(l.previous! + 100) }))),
    });
    expect(res.saved).toBe(rest.length);

    const after = (await getReadingsGrid(mgr, gv.id, PERIOD))!;
    expect(after.done).toBe(rest.length);
    const sample = after.rooms.find((r) => r.roomId === rest[0].roomId)!;
    expect(sample.lines[0].recordedByName).toBe(tech.name);
    expect(sample.lines[0].readingDate).toBe(todayISO());

    // Lưu lại y hệt → không thay đổi
    const again = await saveReadings(tech, {
      buildingId: gv.id, period: PERIOD,
      entries: rest.map((r) => ({ roomId: r.roomId, serviceId: r.lines[0].serviceId, current: String(r.lines[0].previous! + 100) })),
    });
    expect(again).toEqual({ saved: 0, unchanged: rest.length });

    const report = await generateInvoices(mgr, { buildingId: gv.id, period: PERIOD });
    expect(report.created).toBe(rest.length);
    expect(report.skipped).toBe(0);
    expect(report.missing).toEqual([{ roomCode: skip.roomCode, services: ["Tiền điện"] }]);
    const rows = await periodInvoices(gv.id);
    expect(rows).toHaveLength(rest.length);
    expect(rows.every((r) => r.status === "draft")).toBe(true);
    expect(rows.map((r) => r.code)).toContain(`HD-GV01-202611-${rest[0].roomCode}`);

    // Dòng điện đúng: 100 kWh × 3.800
    const inv = rows.find((r) => r.roomId === rest[0].roomId)!;
    const items = await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, inv.id));
    const elec = items.find((i) => i.description === "Tiền điện")!;
    expect(elec.quantity).toBe(100);
    expect(elec.amount).toBe(380_000);
    expect(elec.meta).toEqual({ previous: rest[0].lines[0].previous, current: rest[0].lines[0].previous! + 100 });
    expect(inv.total).toBe(items.reduce((a, i) => a + i.amount, 0));

    // Đã lập HĐ → không sửa chỉ số phòng đó được nữa
    await expect(saveReadings(mgr, {
      buildingId: gv.id, period: PERIOD,
      entries: [{ roomId: rest[0].roomId, serviceId: rest[0].lines[0].serviceId, current: String(rest[0].lines[0].previous! + 5) }],
    })).rejects.toBeInstanceOf(FieldsError);

    // Ghi nốt phòng còn thiếu → lập lại chỉ tạo 1
    await saveReadings(mgr, {
      buildingId: gv.id, period: PERIOD,
      entries: skip.lines.map((l) => ({ roomId: skip.roomId, serviceId: l.serviceId, current: String(l.previous! + 50) })),
    });
    const report2 = await generateInvoices(mgr, { buildingId: gv.id, period: PERIOD });
    expect(report2).toMatchObject({ created: 1, skipped: rest.length, missing: [] });
  });

  it("chạy lại lập hóa đơn không nhân đôi", async () => {
    const before = await periodInvoices(gv.id);
    const report = await generateInvoices(mgr, { buildingId: gv.id, period: PERIOD });
    expect(report.created).toBe(0);
    expect(report.skipped).toBe(before.length);
    expect(await periodInvoices(gv.id)).toHaveLength(before.length);
    invoiceIds = before.map((r) => r.id);
  });

  it("tổng quan kỳ: đủ chỉ số, toàn bộ là nháp", async () => {
    const o = (await getBillingOverview(mgr, gv.id, PERIOD))!;
    expect(o.readings.done).toBe(o.readings.total);
    expect(o.drafts).toBe(invoiceIds.length);
    expect(o.issued).toBe(0);
    expect(o.notInvoiced).toHaveLength(0);
    expect(o.collection.receivable).toBe(0); // nháp chưa tính phải thu
  });

  it("hóa đơn nháp: thêm phụ thu & giảm trừ, chặn giảm trừ vượt tổng", async () => {
    const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceIds[0]));
    await addInvoiceLine(mgr, { invoiceId: inv.id, kind: "other", description: "Phí sửa khóa cửa", amount: "150k" });
    const sum = await addInvoiceLine(mgr, { invoiceId: inv.id, kind: "discount", description: "Giảm giá khách quen", amount: "100.000" });
    expect(sum).toEqual({ subtotal: inv.subtotal + 150_000, discount: 100_000, total: inv.total + 50_000 });
    const [after] = await db.select().from(invoices).where(eq(invoices.id, inv.id));
    expect(after.total).toBe(inv.total + 50_000);
    const items = await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, inv.id));
    expect(items.find((i) => i.kind === "discount")?.amount).toBe(-100_000);
    await expect(addInvoiceLine(mgr, { invoiceId: inv.id, kind: "discount", description: "Giảm quá tay", amount: after.total + 1 }))
      .rejects.toThrow(/vượt quá/);
    await expect(addInvoiceLine(await userByEmail(DEMO.investorAP), { invoiceId: inv.id, kind: "other", description: "abc", amount: 1000 }))
      .rejects.toBeInstanceOf(ForbiddenError);
  });

  it("không thu tiền được hóa đơn nháp", async () => {
    await expect(recordPayment(mgr, { invoiceId: invoiceIds[0], amount: 1000, method: "cash" })).rejects.toThrow(/chưa phát hành/);
  });

  it("phát hành tất cả nháp → issueDate hôm nay, dueDate = ngày 5 tháng 12, 1 dòng nhật ký cấp tòa", async () => {
    const res = await issueAllDrafts(mgr, { buildingId: gv.id, period: PERIOD });
    expect(res.issued).toBe(invoiceIds.length);
    expect(res.dueDate).toBe("2026-12-05");
    const rows = await periodInvoices(gv.id);
    for (const r of rows) {
      expect(r.status).toBe("issued");
      expect(r.issueDate).toBe(todayISO());
      expect(r.dueDate).toBe(`2026-12-${String(gv.dueDay).padStart(2, "0")}`);
    }
    const logs = await db.select().from(logbookEntries)
      .where(and(eq(logbookEntries.buildingId, gv.id), like(logbookEntries.title, "Phát hành % hóa đơn Tháng 11/2026")));
    expect(logs).toHaveLength(1);
    expect(logs[0].title).toBe(`Phát hành ${invoiceIds.length} hóa đơn Tháng 11/2026`);
    expect(logs[0].roomId).toBeNull();
    const audits = await db.select().from(auditLogs).where(and(eq(auditLogs.action, "invoice.issue"), eq(auditLogs.buildingId, gv.id)));
    expect(audits).toHaveLength(1);
    // Chạy lại không phát hành gì thêm
    expect((await issueAllDrafts(mgr, { buildingId: gv.id, period: PERIOD })).issued).toBe(0);
    // Đã phát hành → không sửa được
    await expect(addInvoiceLine(mgr, { invoiceId: invoiceIds[0], kind: "other", description: "Phụ thu", amount: 1000 }))
      .rejects.toThrow(/không sửa được/);
  });

  it("thu một phần → partially_paid; thu vượt → lỗi; thu đủ → paid", async () => {
    const id = invoiceIds[1];
    const [inv] = await db.select().from(invoices).where(eq(invoices.id, id));
    const part = Math.floor(inv.total / 2);
    const r1 = await recordPayment(mgr, { invoiceId: id, amount: String(part), method: "bank", reference: "FT123456", paidAt: todayISO() });
    expect(r1.status).toBe("partially_paid");
    expect(r1.remaining).toBe(inv.total - part);

    await expect(recordPayment(mgr, { invoiceId: id, amount: inv.total - part + 1, method: "cash" })).rejects.toThrow(/vượt quá/);
    await expect(recordPayment(mgr, { invoiceId: id, amount: 1000, method: "bitcoin" })).rejects.toThrow();
    await expect(recordPayment(mgr, { invoiceId: id, amount: 1000, method: "cash", paidAt: "2099-01-01" })).rejects.toThrow();

    const acc = await userByEmail(DEMO.accountant);
    const r2 = await recordPayment(acc, { invoiceId: id, amount: inv.total - part, method: "cash" });
    expect(r2.status).toBe("paid");
    expect(r2.remaining).toBe(0);
    await expect(recordPayment(mgr, { invoiceId: id, amount: 1, method: "cash" })).rejects.toThrow(/thu đủ/);

    const [after] = await db.select().from(invoices).where(eq(invoices.id, id));
    expect(after).toMatchObject({ status: "paid", paidAmount: inv.total });
    const ps = await db.select().from(payments).where(eq(payments.invoiceId, id));
    expect(ps.map((p) => p.amount).sort((a, b) => a - b)).toEqual([part, inv.total - part].sort((a, b) => a - b));
    const audits = await db.select().from(auditLogs).where(eq(auditLogs.action, "payment.create"));
    expect(audits.filter((a) => (a.data as { invoiceId?: string })?.invoiceId === id)).toHaveLength(2);
    const logs = await db.select().from(logbookEntries).where(and(eq(logbookEntries.refId, id), eq(logbookEntries.category, "payment")));
    expect(logs).toHaveLength(2);
    expect(logs.every((l) => l.roomId === inv.roomId)).toBe(true);
  });

  it("không hủy được hóa đơn đã có phiếu thu; hủy hóa đơn chưa thu (bắt buộc lý do) rồi lập lại với mã có hậu tố", async () => {
    await expect(voidInvoice(mgr, { invoiceId: invoiceIds[1], reason: "Nhập sai" })).rejects.toThrow(/phiếu thu/);
    const id = invoiceIds[2];
    await expect(voidInvoice(mgr, { invoiceId: id })).rejects.toThrow(/lý do/);
    const [inv] = await db.select().from(invoices).where(eq(invoices.id, id));
    await voidInvoice(mgr, { invoiceId: id, reason: "Sai chỉ số điện" });
    const [voided] = await db.select().from(invoices).where(eq(invoices.id, id));
    expect(voided).toMatchObject({ status: "void", voidReason: "Sai chỉ số điện" });
    await expect(recordPayment(mgr, { invoiceId: id, amount: 1000, method: "cash" })).rejects.toThrow(/đã hủy/);

    const report = await generateInvoices(mgr, { buildingId: gv.id, period: PERIOD });
    expect(report.created).toBe(1);
    expect(report.createdCodes).toEqual([`${inv.code}-2`]);
    const [redo] = await db.select().from(invoices).where(eq(invoices.code, `${inv.code}-2`));
    expect(redo).toMatchObject({ status: "draft", contractId: inv.contractId, total: inv.total });

    // Hủy nháp (không cần lý do) → void, rồi phát hành lẻ 1 hóa đơn lập lại
    await voidInvoice(mgr, { invoiceId: redo.id });
    const [redoVoid] = await db.select().from(invoices).where(eq(invoices.id, redo.id));
    expect(redoVoid.status).toBe("void");
    const report2 = await generateInvoices(mgr, { buildingId: gv.id, period: PERIOD });
    expect(report2.createdCodes).toEqual([`${inv.code}-3`]);
    const [redo3] = await db.select().from(invoices).where(eq(invoices.code, `${inv.code}-3`));
    const single = await issueInvoice(mgr, { invoiceId: redo3.id });
    expect(single.issued).toBe(1);
    const [issued3] = await db.select().from(invoices).where(eq(invoices.id, redo3.id));
    expect(issued3).toMatchObject({ status: "issued", dueDate: "2026-12-05" });
    expect(await periodInvoices(gv.id)).toHaveLength(invoiceIds.length);
  });

  it("tổng quan thu tiền sau phát hành", async () => {
    const o = (await getBillingOverview(mgr, gv.id, PERIOD))!;
    expect(o.drafts).toBe(0);
    expect(o.issued).toBe(invoiceIds.length);
    expect(o.collection.count).toBe(invoiceIds.length);
    expect(o.collection.paidCount).toBe(1);
    expect(o.collection.outstanding).toBe(o.collection.receivable - o.collection.collected);
    expect(o.collection.debtRooms).toBe(invoiceIds.length - 1);
  });
});

describe("Phân quyền & phạm vi", () => {
  let gvInvoiceId: string;
  beforeAll(async () => {
    const [inv] = await db.select().from(invoices).where(and(eq(invoices.buildingId, gv.id), eq(invoices.status, "issued")));
    gvInvoiceId = inv.id;
  });

  it("Quản lý Bình Minh không đọc / thu được hóa đơn GV01", async () => {
    const bm = await userByEmail(DEMO.managerBM);
    expect(await getInvoiceDetail(bm, gvInvoiceId)).toBeNull();
    await expect(recordPayment(bm, { invoiceId: gvInvoiceId, amount: 1000, method: "cash" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(voidInvoice(bm, { invoiceId: gvInvoiceId, reason: "thử" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(generateInvoices(bm, { buildingId: gv.id, period: PERIOD })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await getReadingsGrid(bm, gv.id, PERIOD)).toBeNull();
    expect(await getBillingOverview(bm, gv.id, PERIOD)).toBeNull();
    const list = await listInvoices(bm, {});
    expect(list.rows.length).toBeGreaterThan(0);
    expect(list.rows.every((r) => r.buildingCode === "TD01")).toBe(true);
    expect((await listInvoices(bm, { buildingId: gv.id })).rows).toHaveLength(0);
    expect((await listInvoicesForExport(bm, { buildingId: gv.id })).length).toBe(0);
  });

  it("Kế toán thấy hóa đơn của cả 2 CĐT", async () => {
    const acc = await userByEmail(DEMO.accountant);
    const list = await listInvoices(acc, { pageSize: 500 });
    const codes = new Set(list.rows.map((r) => r.buildingCode));
    expect(codes).toEqual(new Set(["GV01", "BT01", "TD01"]));
    expect(await getInvoiceDetail(acc, gvInvoiceId)).not.toBeNull();
  });

  it("CĐT An Phát xem được nhưng không ghi nhận thu tiền", async () => {
    const inv = await userByEmail(DEMO.investorAP);
    const detail = await getInvoiceDetail(inv, gvInvoiceId);
    expect(detail?.invoice.id).toBe(gvInvoiceId);
    expect(detail?.items.length).toBeGreaterThan(0);
    await expect(recordPayment(inv, { invoiceId: gvInvoiceId, amount: 1000, method: "cash" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(issueAllDrafts(inv, { buildingId: gv.id, period: PERIOD })).rejects.toBeInstanceOf(ForbiddenError);
    const [before] = await db.select().from(invoices).where(eq(invoices.id, gvInvoiceId));
    expect(before.paidAmount).toBe(0);
  });

  it("id lạ / không phải uuid → null, không lỗi CSDL", async () => {
    expect(await getInvoiceDetail(mgr, "khong-phai-uuid")).toBeNull();
    expect(await getInvoiceDetail(mgr, "00000000-0000-4000-8000-000000000000")).toBeNull();
    await expect(recordPayment(mgr, { invoiceId: "abc", amount: 1, method: "cash" })).rejects.toThrow();
  });

  it("công nợ quá hạn: hóa đơn T10 chưa thu (hạn 05/11) nằm trong danh sách, chỉ trong phạm vi", async () => {
    const overdue = await listOverdue(mgr);
    expect(overdue.rows.length).toBeGreaterThan(0);
    expect(overdue.rows.every((r) => r.dueDate! < todayISO() && r.total > r.paidAmount)).toBe(true);
    expect(overdue.rows.every((r) => r.buildingCode !== "TD01")).toBe(true);
    const w = await getCollectionWidget(mgr);
    expect(w.period).toBe(PERIOD);
    expect(w.overdue.count).toBe(overdue.count);
  });

  it("khối hóa đơn trên trang phòng: chỉ khi phòng thuộc tòa trong phạm vi", async () => {
    const [inv] = await db.select().from(invoices).where(eq(invoices.id, gvInvoiceId));
    const data = await getRoomBilling(mgr, inv.roomId, gv.id);
    expect(data?.recent.length).toBeGreaterThan(0);
    expect(data?.recent.length).toBeLessThanOrEqual(6);
    expect(data?.lastReading?.period).toBe(PERIOD);
    expect(data!.debt.amount).toBeGreaterThan(0);
    expect(await getRoomBilling(await userByEmail(DEMO.managerBM), inv.roomId, gv.id)).toBeNull();
    expect(await getRoomBilling(mgr, inv.roomId, td.id)).toBeNull();
  });
});

describe("Bảng giá dịch vụ", () => {
  it("đổi giá điện → audit price_change; hóa đơn đã lập giữ nguyên giá cũ", async () => {
    const data = (await listServices(mgr, gv.id))!;
    const dien = data.services.find((s) => s.code === "dien")!;
    await saveService(mgr, {
      id: dien.id, buildingId: gv.id, name: dien.name, code: dien.code, kind: dien.kind, unit: dien.unit,
      unitPrice: "4.000", active: "on", sortOrder: String(dien.sortOrder),
    });
    const [after] = await db.select().from(services).where(eq(services.id, dien.id));
    expect(after.unitPrice).toBe(4_000);
    const audits = await db.select().from(auditLogs).where(and(eq(auditLogs.action, "service.price_change"), eq(auditLogs.entityId, dien.id)));
    expect(audits).toHaveLength(1);
    expect((audits[0].data as { changes: Record<string, unknown> }).changes.unitPrice).toEqual({ from: 3_800, to: 4_000 });
    const elecItems = await db.select().from(invoiceItems).where(eq(invoiceItems.serviceId, dien.id));
    expect(elecItems.every((i) => i.unitPrice === 3_800)).toBe(true);
  });

  it("thêm dịch vụ mới, chặn trùng mã; không sửa được tòa ngoài phạm vi / không có quyền", async () => {
    const row = await saveService(mgr, { buildingId: gv.id, name: "Giặt sấy", code: "Giat_Say", kind: "per_unit", unit: "lần", unitPrice: "30k", active: "on", sortOrder: "9" });
    expect(row).toMatchObject({ code: "giat_say", unitPrice: 30_000, active: true, sortOrder: 9 });
    await expect(saveService(mgr, { buildingId: gv.id, name: "Trùng", code: "dien", kind: "metered", unit: "kWh", unitPrice: 1, active: true, sortOrder: 0 }))
      .rejects.toBeInstanceOf(FieldsError);
    await expect(saveService(await userByEmail(DEMO.managerBM), { buildingId: gv.id, name: "Xe đạp", code: "xe_dap", kind: "per_room", unit: "phòng", unitPrice: 1, active: true, sortOrder: 0 }))
      .rejects.toBeInstanceOf(ForbiddenError);
    await expect(saveService(await userByEmail(DEMO.accountant), { buildingId: gv.id, name: "Xe đạp", code: "xe_dap", kind: "per_room", unit: "phòng", unitPrice: 1, active: true, sortOrder: 0 }))
      .rejects.toBeInstanceOf(ForbiddenError);
    expect(await listServices(await userByEmail(DEMO.managerBM), gv.id)).toBeNull();
  });
});
