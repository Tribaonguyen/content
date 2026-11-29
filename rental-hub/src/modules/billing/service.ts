/**
 * MODULE CHỈ SỐ & HÓA ĐƠN — nghiệp vụ ghi (server-only). Mỗi hàm nhận (user, input), tự kiểm tra
 * quyền thao tác + phạm vi dữ liệu, nên gọi được trực tiếp trong test (không cần cookie).
 * Server Action (actions.ts) chỉ là lớp mỏng gọi vào đây.
 */
import "server-only";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { buildings, rooms } from "@/db/schema/core";
import { invoiceItems, invoices, meterReadings, payments, services, SERVICE_KINDS } from "@/db/schema/billing";
import { assertCan, type SessionUser } from "@/core/auth/session";
import { assertBuildingAccess, canAccessBuilding } from "@/core/scope";
import { BusinessError, NotFoundError } from "@/core/errors";
import { writeAudit } from "@/core/audit";
import { logActivity } from "@/core/activity";
import { formatDate, formatVND, isValidPeriod, parseMoney, periodLabel, todayISO } from "@/core/format";
import { PAYMENT_METHODS } from "@/core/labels";
import {
  computeInvoice, dueDateFor, invoiceCodeBase, nextStatus, parseReading, summarizeLines, uniqueInvoiceCode,
} from "./logic";
import { buildReadingRooms, isUuid, loadPeriodContext } from "./queries";

// ============================================================================
// Schema dùng chung (nhận được cả chuỗi từ form lẫn số từ code)
// ============================================================================

const idSchema = (label = "Mã") => z.string({ error: `Thiếu ${label.toLowerCase()}` }).refine(isUuid, `${label} không hợp lệ`);
const periodSchema = z.string({ error: "Chọn kỳ" }).refine((p) => isValidPeriod(p), "Kỳ không hợp lệ (YYYY-MM)");
const money = (label: string, opts: { min?: number } = {}) =>
  z.preprocess(
    (v) => (typeof v === "number" ? v : v === undefined || v === null || v === "" ? undefined : parseMoney(String(v)) ?? Number.NaN),
    z.number({ error: `Nhập ${label.toLowerCase()} hợp lệ (vd: 4.100.000 hoặc 4tr1)` })
      .int(`${label} phải là số nguyên`)
      .min(opts.min ?? 0, `${label} phải ≥ ${formatVND(opts.min ?? 0)}`)
      .max(100_000_000_000, `${label} quá lớn`),
  );
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() || undefined : v ?? undefined), z.string().max(max, `Tối đa ${max} ký tự`).optional());
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ").refine((d) => !Number.isNaN(Date.parse(d)), "Ngày không hợp lệ");

/** Lỗi nghiệp vụ kèm lỗi theo ô (lưới chỉ số). */
export class FieldsError extends BusinessError {
  constructor(message: string, public fieldErrors: Record<string, string>) {
    super(message);
    this.name = "FieldsError";
  }
}

async function loadInvoiceForUser(user: SessionUser, invoiceId: string) {
  if (!isUuid(invoiceId)) throw new NotFoundError("Không tìm thấy hóa đơn.");
  const db = await getDb();
  const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
  // Ngoài phạm vi → coi như không tồn tại (không lộ thông tin)
  if (!inv || !(await canAccessBuilding(user, inv.buildingId))) throw new NotFoundError("Không tìm thấy hóa đơn.");
  return inv;
}

async function loadBuilding(buildingId: string) {
  const db = await getDb();
  const [b] = await db.select().from(buildings).where(eq(buildings.id, buildingId)).limit(1);
  if (!b) throw new NotFoundError("Không tìm thấy tòa nhà.");
  return b;
}

// ============================================================================
// Ghi chỉ số
// ============================================================================

export const saveReadingsSchema = z.object({
  buildingId: idSchema("Tòa nhà"),
  period: periodSchema,
  entries: z.array(z.object({
    roomId: idSchema("Phòng"),
    serviceId: idSchema("Dịch vụ"),
    previous: z.union([z.string(), z.number()]).optional().nullable(),
    current: z.union([z.string(), z.number()]).optional().nullable(),
  })).max(5_000),
});
export type SaveReadingsInput = z.input<typeof saveReadingsSchema>;

/** Khóa ô trong lưới: `cur:{roomId}:{serviceId}` / `prev:{roomId}:{serviceId}`. */
export const readingField = (kind: "cur" | "prev", roomId: string, serviceId: string) => `${kind}:${roomId}:${serviceId}`;

/**
 * Lưu chỉ số 1 lần cho cả tòa (upsert theo room + service + period). Ô để trống được bỏ qua.
 * Chỉ số cũ lấy từ kỳ trước (server quyết định); chỉ khi chưa có mới dùng giá trị người dùng nhập.
 */
export async function saveReadings(user: SessionUser, input: SaveReadingsInput) {
  assertCan(user, "reading.record");
  const data = saveReadingsSchema.parse(input);
  await assertBuildingAccess(user, data.buildingId);
  const db = await getDb();
  const ctx = await loadPeriodContext(db, data.buildingId, data.period);
  const roomsGrid = buildReadingRooms(ctx);
  const lineOf = new Map(roomsGrid.flatMap((r) => r.lines.map((l) => [ctx.readingKey(r.roomId, l.serviceId), { room: r, line: l }] as const)));

  const errors: Record<string, string> = {};
  const toSave: { roomId: string; serviceId: string; previousValue: number; currentValue: number }[] = [];
  let unchanged = 0;
  for (const e of data.entries) {
    const found = lineOf.get(ctx.readingKey(e.roomId, e.serviceId));
    const curKey = readingField("cur", e.roomId, e.serviceId);
    if (!found) { errors[curKey] = "Phòng/dịch vụ không cần ghi chỉ số kỳ này"; continue; }
    const { room, line } = found;
    const current = parseReading(e.current ?? undefined);
    if (current === undefined) continue; // bỏ trống → bỏ qua
    if (current === null) { errors[curKey] = "Chỉ số không hợp lệ (tối đa 2 số lẻ)"; continue; }
    if (room.locked) {
      if (line.current !== current) errors[curKey] = `Phòng ${room.roomCode} đã lập hóa đơn kỳ này — hủy hóa đơn trước khi sửa chỉ số`;
      continue;
    }
    let previous: number;
    if (line.previousLocked) {
      previous = line.previous!;
    } else {
      const p = parseReading(e.previous ?? undefined);
      if (p === undefined || p === null) { errors[readingField("prev", e.roomId, e.serviceId)] = "Nhập chỉ số cũ (lúc nhận phòng)"; continue; }
      previous = p;
    }
    if (current < previous) { errors[curKey] = `Chỉ số mới nhỏ hơn chỉ số cũ (${previous})`; continue; }
    if (line.current === current && line.previous === previous) { unchanged++; continue; }
    toSave.push({ roomId: e.roomId, serviceId: e.serviceId, previousValue: previous, currentValue: current });
  }
  const errCount = Object.keys(errors).length;
  if (errCount) throw new FieldsError(`Có ${errCount} ô chưa hợp lệ — chưa lưu gì. Vui lòng sửa các ô tô đỏ.`, errors);

  if (toSave.length) {
    const today = todayISO();
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx.insert(meterReadings)
        .values(toSave.map((r) => ({ ...r, buildingId: data.buildingId, period: data.period, readingDate: today, recordedBy: user.id })))
        .onConflictDoUpdate({
          target: [meterReadings.roomId, meterReadings.serviceId, meterReadings.period],
          set: {
            previousValue: sql`excluded.previous_value`,
            currentValue: sql`excluded.current_value`,
            readingDate: sql`excluded.reading_date`,
            recordedBy: sql`excluded.recorded_by`,
            updatedAt: now,
          },
        });
      await writeAudit({
        userId: user.id, action: "reading.save", entityType: "meter_reading", buildingId: data.buildingId,
        data: { period: data.period, count: toSave.length },
      }, tx);
    });
  }
  return { saved: toSave.length, unchanged };
}

// ============================================================================
// Lập hóa đơn (idempotent)
// ============================================================================

const periodInputSchema = z.object({ buildingId: idSchema("Tòa nhà"), period: periodSchema });
export type PeriodInput = z.input<typeof periodInputSchema>;

export type GenerateReport = {
  period: string;
  created: number;
  skipped: number;
  missing: { roomCode: string; services: string[] }[];
  warnings: string[];
  createdCodes: string[];
  total: number;
};

/**
 * Lập hóa đơn NHÁP cho mọi HĐ có hiệu lực trong kỳ chưa có hóa đơn (non-void).
 * Chạy lại không nhân đôi: HĐ đã có hóa đơn → bỏ qua; ràng buộc unique (contract, period) chặn lần cuối.
 */
export async function generateInvoices(user: SessionUser, input: PeriodInput): Promise<GenerateReport> {
  assertCan(user, "invoice.manage");
  const { buildingId, period } = periodInputSchema.parse(input);
  await assertBuildingAccess(user, buildingId);
  const db = await getDb();
  const building = await loadBuilding(buildingId);
  const ctx = await loadPeriodContext(db, buildingId, period);

  const prefix = `HD-${building.code}-${period.replace("-", "")}-`;
  const takenRows = await db.select({ code: invoices.code }).from(invoices).where(like(invoices.code, `${prefix}%`));
  const taken = new Set(takenRows.map((r) => r.code));

  const report: GenerateReport = { period, created: 0, skipped: 0, missing: [], warnings: [], createdCodes: [], total: 0 };
  const roomsWithMany = new Set(ctx.billable.filter((c, _i, arr) => arr.filter((x) => x.roomId === c.roomId).length > 1).map((c) => c.roomId));

  for (const c of ctx.billable) {
    if (ctx.invoiceByContract.has(c.id)) { report.skipped++; continue; }
    const skipMetered = ctx.meteredOwner.get(c.roomId) !== c.id;
    const result = computeInvoice({
      period,
      building: { prorateRent: building.prorateRent },
      contract: { startDate: c.startDate, moveOutDate: c.moveOutDate, rentAmount: c.rentAmount, occupants: c.occupants },
      services: ctx.services,
      contractServices: ctx.csByContract.get(c.id) ?? [],
      readings: [...ctx.readings.values()].filter((r) => r.roomId === c.roomId),
      skipMetered,
    });
    if (!result.ok) {
      if (result.error === "missing_readings") report.missing.push({ roomCode: c.roomCode, services: result.missing.map((m) => m.name) });
      continue;
    }
    if (skipMetered && roomsWithMany.has(c.roomId)) {
      report.warnings.push(`Phòng ${c.roomCode} có 2 hợp đồng trong kỳ: điện/nước theo chỉ số chỉ tính cho HĐ sau — kiểm tra lại HĐ ${c.code} (thêm phụ thu nếu cần).`);
    }
    const code = uniqueInvoiceCode(invoiceCodeBase(building.code, period, c.roomCode), taken);
    const created = await db.transaction(async (tx) => {
      const [inv] = await tx.insert(invoices).values({
        code, buildingId, roomId: c.roomId, contractId: c.id, period, status: "draft",
        subtotal: result.subtotal, discount: result.discount, total: result.total, paidAmount: 0, createdBy: user.id,
      }).onConflictDoNothing().returning({ id: invoices.id });
      if (!inv) return false; // đã có người khác lập cùng lúc
      await tx.insert(invoiceItems).values(result.lines.map((l) => ({ ...l, invoiceId: inv.id })));
      return true;
    });
    if (created) {
      report.created++;
      report.total += result.total;
      report.createdCodes.push(code);
    } else {
      report.skipped++;
    }
  }

  if (report.created) {
    await writeAudit({
      userId: user.id, action: "invoice.generate", entityType: "invoice", buildingId,
      data: { period, created: report.created, total: report.total, codes: report.createdCodes },
    });
  }
  return report;
}

// ============================================================================
// Phát hành
// ============================================================================

async function issue(user: SessionUser, building: typeof buildings.$inferSelect, period: string, ids: string[], single: boolean) {
  if (!ids.length) return { issued: 0, total: 0, dueDate: dueDateFor(period, building.dueDay) };
  const db = await getDb();
  const today = todayISO();
  const dueDate = dueDateFor(period, building.dueDay);
  return db.transaction(async (tx) => {
    const rows = await tx.update(invoices)
      .set({
        status: sql`case when ${invoices.total} <= ${invoices.paidAmount} then 'paid' else 'issued' end`,
        issueDate: today, dueDate, updatedAt: new Date(),
      })
      .where(and(inArray(invoices.id, ids), eq(invoices.status, "draft"), eq(invoices.buildingId, building.id), eq(invoices.period, period)))
      .returning({ id: invoices.id, code: invoices.code, total: invoices.total, roomId: invoices.roomId });
    if (!rows.length) return { issued: 0, total: 0, dueDate };
    const total = rows.reduce((a, r) => a + r.total, 0);
    await writeAudit({
      userId: user.id, action: "invoice.issue", entityType: "invoice", entityId: single ? rows[0].id : null, buildingId: building.id,
      data: { period, count: rows.length, total, issueDate: today, dueDate, codes: rows.map((r) => r.code) },
    }, tx);
    await logActivity({
      buildingId: building.id,
      roomId: single ? rows[0].roomId : null,
      category: "system",
      title: single ? `Phát hành hóa đơn ${rows[0].code} (${periodLabel(period)})` : `Phát hành ${rows.length} hóa đơn ${periodLabel(period)}`,
      content: `Tổng phải thu ${formatVND(total)} · Hạn thanh toán ${formatDate(dueDate)}`,
      userId: user.id,
      refType: "invoice",
      refId: single ? rows[0].id : undefined,
    }, tx);
    return { issued: rows.length, total, dueDate };
  });
}

/** Phát hành tất cả hóa đơn nháp của tòa trong kỳ: 1 dòng nhật ký cấp tòa + audit. */
export async function issueAllDrafts(user: SessionUser, input: PeriodInput) {
  assertCan(user, "invoice.manage");
  const { buildingId, period } = periodInputSchema.parse(input);
  await assertBuildingAccess(user, buildingId);
  const building = await loadBuilding(buildingId);
  const db = await getDb();
  const drafts = await db.select({ id: invoices.id }).from(invoices)
    .where(and(eq(invoices.buildingId, buildingId), eq(invoices.period, period), eq(invoices.status, "draft")));
  return issue(user, building, period, drafts.map((d) => d.id), false);
}

/** Phát hành 1 hóa đơn nháp. */
export async function issueInvoice(user: SessionUser, input: { invoiceId: string }) {
  assertCan(user, "invoice.manage");
  const inv = await loadInvoiceForUser(user, input.invoiceId);
  if (inv.status !== "draft") throw new BusinessError("Chỉ phát hành được hóa đơn nháp.");
  const building = await loadBuilding(inv.buildingId);
  return issue(user, building, inv.period, [inv.id], true);
}

// ============================================================================
// Sửa hóa đơn nháp: phụ thu / giảm trừ
// ============================================================================

export const addLineSchema = z.object({
  invoiceId: idSchema("Hóa đơn"),
  kind: z.enum(["other", "discount"], { error: "Chọn loại khoản" }),
  description: z.string({ error: "Nhập nội dung" }).trim().min(2, "Nhập nội dung (vd: Phí sửa khóa)").max(200, "Tối đa 200 ký tự"),
  amount: money("Số tiền", { min: 1 }),
});
export type AddLineInput = { invoiceId: string; kind: "other" | "discount"; description: string; amount: number | string };

export async function addInvoiceLine(user: SessionUser, input: AddLineInput) {
  assertCan(user, "invoice.manage");
  const data = addLineSchema.parse(input);
  const inv = await loadInvoiceForUser(user, data.invoiceId);
  if (inv.status !== "draft") throw new BusinessError("Hóa đơn đã phát hành không sửa được — hủy hóa đơn rồi lập lại.");
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [locked] = await tx.select({ status: invoices.status }).from(invoices).where(eq(invoices.id, inv.id)).for("update");
    if (locked?.status !== "draft") throw new BusinessError("Hóa đơn không còn ở trạng thái nháp.");
    const items = await tx.select({ kind: invoiceItems.kind, amount: invoiceItems.amount, sortOrder: invoiceItems.sortOrder })
      .from(invoiceItems).where(eq(invoiceItems.invoiceId, inv.id));
    const amount = data.kind === "discount" ? -data.amount : data.amount;
    const sum = summarizeLines([...items, { kind: data.kind, amount }]);
    if (sum.total < 0) throw new BusinessError(`Giảm trừ vượt quá tổng hóa đơn (${formatVND(sum.subtotal)}).`);
    const sortOrder = Math.max(0, ...items.map((i) => i.sortOrder)) + 1;
    await tx.insert(invoiceItems).values({
      invoiceId: inv.id, kind: data.kind, description: data.description, quantity: 1, unit: null,
      unitPrice: amount, amount, meta: null, sortOrder,
    });
    await tx.update(invoices).set({ ...sum, updatedAt: new Date() }).where(eq(invoices.id, inv.id));
    await writeAudit({
      userId: user.id, action: "invoice.add_line", entityType: "invoice", entityId: inv.id, buildingId: inv.buildingId,
      data: { code: inv.code, kind: data.kind, description: data.description, amount, totalBefore: inv.total, totalAfter: sum.total },
    }, tx);
    return sum;
  });
}

// ============================================================================
// Hủy hóa đơn
// ============================================================================

export const voidSchema = z.object({
  invoiceId: idSchema("Hóa đơn"),
  reason: optionalText(500),
});
export type VoidInput = { invoiceId: string; reason?: string | null };

/** Hủy nháp, hoặc hủy hóa đơn đã phát hành (bắt buộc lý do, chỉ khi CHƯA có phiếu thu). */
export async function voidInvoice(user: SessionUser, input: VoidInput) {
  assertCan(user, "invoice.manage");
  const data = voidSchema.parse(input);
  const inv = await loadInvoiceForUser(user, data.invoiceId);
  if (inv.status === "void") throw new BusinessError("Hóa đơn đã bị hủy trước đó.");
  const wasDraft = inv.status === "draft";
  if (!wasDraft && (!data.reason || data.reason.length < 3)) throw new BusinessError("Nhập lý do hủy hóa đơn (tối thiểu 3 ký tự).");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [locked] = await tx.select({ status: invoices.status, paidAmount: invoices.paidAmount }).from(invoices).where(eq(invoices.id, inv.id)).for("update");
    if (!locked || locked.status === "void") throw new BusinessError("Hóa đơn đã bị hủy trước đó.");
    const [{ n }] = await tx.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(payments).where(eq(payments.invoiceId, inv.id));
    if (n > 0 || locked.paidAmount !== 0) throw new BusinessError("Hóa đơn đã có phiếu thu — không thể hủy. Lập phiếu điều chỉnh trước.");
    const reason = data.reason ?? (wasDraft ? "Hủy hóa đơn nháp" : "");
    await tx.update(invoices).set({ status: "void", voidReason: reason, updatedAt: new Date() }).where(eq(invoices.id, inv.id));
    await writeAudit({
      userId: user.id, action: "invoice.void", entityType: "invoice", entityId: inv.id, buildingId: inv.buildingId,
      data: { code: inv.code, fromStatus: locked.status, total: inv.total, reason },
    }, tx);
    if (!wasDraft) {
      await logActivity({
        buildingId: inv.buildingId, roomId: inv.roomId, category: "system",
        title: `Hủy hóa đơn ${inv.code}`, content: `Lý do: ${reason} · Số tiền ${formatVND(inv.total)}`,
        userId: user.id, refType: "invoice", refId: inv.id,
      }, tx);
    }
  });
  return { code: inv.code };
}

// ============================================================================
// Thu tiền
// ============================================================================

export const paymentSchema = z.object({
  invoiceId: idSchema("Hóa đơn"),
  amount: money("Số tiền", { min: 1 }),
  method: z.string({ error: "Chọn phương thức" }).refine((m) => m in PAYMENT_METHODS, "Phương thức không hợp lệ"),
  paidAt: z.preprocess((v) => (v === undefined || v === null || v === "" ? todayISO() : v), isoDate)
    .refine((d) => d <= todayISO(), "Ngày thu không được ở tương lai"),
  reference: optionalText(100),
  note: optionalText(500),
});
export type PaymentInput = {
  invoiceId: string;
  amount: number | string;
  method: string;
  /** YYYY-MM-DD, mặc định hôm nay */
  paidAt?: string | null;
  reference?: string | null;
  note?: string | null;
};

/** Ghi nhận thu tiền: insert phiếu thu + cập nhật đã thu/trạng thái trong 1 transaction. Không cho thu vượt số còn nợ. */
export async function recordPayment(user: SessionUser, input: PaymentInput) {
  assertCan(user, "payment.record");
  const data = paymentSchema.parse(input);
  const inv = await loadInvoiceForUser(user, data.invoiceId);
  const db = await getDb();
  const result = await db.transaction(async (tx) => {
    const [cur] = await tx.select().from(invoices).where(eq(invoices.id, inv.id)).for("update");
    if (!cur) throw new NotFoundError("Không tìm thấy hóa đơn.");
    if (cur.status === "draft") throw new BusinessError("Hóa đơn chưa phát hành — phát hành trước khi thu tiền.");
    if (cur.status === "void") throw new BusinessError("Hóa đơn đã hủy, không thu tiền được.");
    const remaining = cur.total - cur.paidAmount;
    if (remaining <= 0) throw new BusinessError("Hóa đơn đã thu đủ.");
    if (data.amount > remaining) throw new BusinessError(`Số tiền thu vượt quá số còn nợ (${formatVND(remaining)}).`);
    const paidAmount = cur.paidAmount + data.amount;
    const status = nextStatus(cur.total, paidAmount);
    const [p] = await tx.insert(payments).values({
      invoiceId: cur.id, buildingId: cur.buildingId, amount: data.amount, method: data.method, paidAt: data.paidAt,
      reference: data.reference ?? null, note: data.note ?? null, recordedBy: user.id,
    }).returning({ id: payments.id });
    await tx.update(invoices).set({ paidAmount, status, updatedAt: new Date() }).where(eq(invoices.id, cur.id));
    await writeAudit({
      userId: user.id, action: "payment.create", entityType: "payment", entityId: p.id, buildingId: cur.buildingId,
      data: { invoiceId: cur.id, code: cur.code, amount: data.amount, method: data.method, paidAt: data.paidAt, reference: data.reference ?? null, paidBefore: cur.paidAmount, paidAfter: paidAmount, status },
    }, tx);
    const [room] = await tx.select({ code: rooms.code }).from(rooms).where(eq(rooms.id, cur.roomId)).limit(1);
    await logActivity({
      buildingId: cur.buildingId, roomId: cur.roomId, category: "payment",
      title: `Thu tiền phòng ${room?.code ?? ""}: ${formatVND(data.amount)}`,
      content: [
        `Hóa đơn ${cur.code} (${periodLabel(cur.period)})`,
        PAYMENT_METHODS[data.method],
        data.reference ? `Mã GD ${data.reference}` : null,
        paidAmount >= cur.total ? "Đã thu đủ" : `Còn nợ ${formatVND(cur.total - paidAmount)}`,
      ].filter(Boolean).join(" · "),
      userId: user.id, refType: "invoice", refId: cur.id,
      occurredAt: data.paidAt === todayISO() ? new Date() : new Date(`${data.paidAt}T12:00:00+07:00`),
    }, tx);
    return { paymentId: p.id, paidAmount, status, remaining: cur.total - paidAmount };
  });
  return result;
}

// ============================================================================
// Bảng giá dịch vụ
// ============================================================================

export const serviceSchema = z.object({
  id: z.preprocess((v) => (v === "" || v === null ? undefined : v), idSchema("Dịch vụ").optional()),
  buildingId: idSchema("Tòa nhà"),
  name: z.string({ error: "Nhập tên dịch vụ" }).trim().min(2, "Nhập tên dịch vụ").max(100, "Tối đa 100 ký tự"),
  code: z.string({ error: "Nhập mã" }).trim().toLowerCase()
    .regex(/^[a-z0-9_]{2,30}$/, "Mã 2–30 ký tự: chữ thường không dấu, số, gạch dưới (vd: dien, nuoc, xe_dap)"),
  kind: z.enum(SERVICE_KINDS, { error: "Chọn cách tính" }),
  unit: z.string({ error: "Nhập đơn vị" }).trim().min(1, "Nhập đơn vị").max(20, "Tối đa 20 ký tự"),
  unitPrice: money("Đơn giá"),
  active: z.preprocess((v) => v === true || v === "on" || v === "true" || v === "1", z.boolean()),
  sortOrder: z.preprocess((v) => (v === undefined || v === null || v === "" ? 0 : Number(v)), z.number({ error: "Thứ tự phải là số" }).int("Thứ tự phải là số nguyên").min(0).max(999)),
});
export type ServiceInput = {
  id?: string | null;
  buildingId: string;
  name: string;
  code: string;
  kind: string;
  unit: string;
  unitPrice: number | string;
  active: boolean | string;
  sortOrder?: number | string | null;
};

/** Thêm/sửa dịch vụ của tòa. Giá mới chỉ áp dụng cho hóa đơn lập sau. Audit khi tạo/đổi giá. */
export async function saveService(user: SessionUser, input: ServiceInput) {
  assertCan(user, "service.manage");
  const data = serviceSchema.parse(input);
  await assertBuildingAccess(user, data.buildingId);
  const db = await getDb();
  const [dup] = await db.select({ id: services.id }).from(services)
    .where(and(eq(services.buildingId, data.buildingId), eq(services.code, data.code))).limit(1);
  if (dup && dup.id !== data.id) throw new FieldsError("Mã dịch vụ đã tồn tại trong tòa này.", { code: "Mã đã được dùng" });
  const values = { name: data.name, code: data.code, kind: data.kind, unit: data.unit, unitPrice: data.unitPrice, active: data.active, sortOrder: data.sortOrder };

  if (!data.id) {
    return db.transaction(async (tx) => {
      const [row] = await tx.insert(services).values({ ...values, buildingId: data.buildingId }).returning();
      await writeAudit({ userId: user.id, action: "service.create", entityType: "service", entityId: row.id, buildingId: data.buildingId, data: values }, tx);
      return row;
    });
  }

  const [old] = await db.select().from(services).where(eq(services.id, data.id)).limit(1);
  if (!old || old.buildingId !== data.buildingId) throw new NotFoundError("Không tìm thấy dịch vụ.");
  return db.transaction(async (tx) => {
    const [row] = await tx.update(services).set(values).where(eq(services.id, old.id)).returning();
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of Object.keys(values) as (keyof typeof values)[]) {
      if (old[k] !== values[k]) changes[k] = { from: old[k], to: values[k] };
    }
    if (Object.keys(changes).length) {
      await writeAudit({
        userId: user.id, action: changes.unitPrice ? "service.price_change" : "service.update", entityType: "service",
        entityId: old.id, buildingId: data.buildingId, data: { code: old.code, name: old.name, changes },
      }, tx);
    }
    return row;
  });
}
