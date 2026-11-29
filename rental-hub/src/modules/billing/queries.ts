/**
 * MODULE CHỈ SỐ & HÓA ĐƠN — truy vấn đọc (server-only). Mọi hàm nhận `user` và tự lọc phạm vi.
 */
import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { getDb, type DB } from "@/db";
import { buildings, rooms, users } from "@/db/schema/core";
import { contracts, contractServices, tenants } from "@/db/schema/customers";
import { invoiceItems, invoices, meterReadings, payments, services, type InvoiceStatus } from "@/db/schema/billing";
import type { SessionUser } from "@/core/auth/session";
import { canAccessBuilding, scopeFilter } from "@/core/scope";
import { isValidPeriod, periodRange, shiftPeriod, todayISO } from "@/core/format";
import { averageUsage, isContractBillable, round2 } from "./logic";

export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Conn = DB | Tx;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

const num = (col: SQL) => sql<number>`coalesce(${col}, 0)`.mapWith(Number);

// ============================================================================
// Tòa nhà trong phạm vi
// ============================================================================

export type BuildingLite = typeof buildings.$inferSelect;

/** Danh sách tòa (chưa lưu trữ) user được thấy. */
export async function listBuildingsForUser(user: SessionUser) {
  const db = await getDb();
  return db
    .select({ id: buildings.id, code: buildings.code, name: buildings.name })
    .from(buildings)
    .where(and(isNull(buildings.archivedAt), await scopeFilter(user, buildings.id)))
    .orderBy(asc(buildings.code));
}

/** Tòa theo id nếu user có quyền, ngược lại null. */
export async function getBuildingForUser(user: SessionUser, buildingId: string | null | undefined): Promise<BuildingLite | null> {
  if (!isUuid(buildingId)) return null;
  if (!(await canAccessBuilding(user, buildingId))) return null;
  const db = await getDb();
  const [b] = await db.select().from(buildings).where(eq(buildings.id, buildingId)).limit(1);
  return b ?? null;
}

// ============================================================================
// Ngữ cảnh 1 kỳ của 1 tòa (dùng chung: lưới chỉ số, tổng quan, lập hóa đơn)
// ============================================================================

export async function loadPeriodContext(db: Conn, buildingId: string, period: string) {
  const { start, end } = periodRange(period);
  const contractRows = await db
    .select({
      id: contracts.id, code: contracts.code, roomId: contracts.roomId, status: contracts.status,
      startDate: contracts.startDate, moveOutDate: contracts.moveOutDate, rentAmount: contracts.rentAmount,
      occupants: contracts.occupants, roomCode: rooms.code, roomFloor: rooms.floor, tenantName: tenants.fullName,
    })
    .from(contracts)
    .innerJoin(rooms, eq(rooms.id, contracts.roomId))
    .leftJoin(tenants, eq(tenants.id, contracts.primaryTenantId))
    .where(and(
      eq(contracts.buildingId, buildingId),
      inArray(contracts.status, ["active", "ended"]),
      lte(contracts.startDate, end),
      or(isNull(contracts.moveOutDate), gte(contracts.moveOutDate, start)),
    ))
    .orderBy(asc(rooms.floor), asc(rooms.code), asc(contracts.startDate));
  const billable = contractRows.filter((c) => isContractBillable(c, period));

  const svcRows = await db.select().from(services).where(eq(services.buildingId, buildingId))
    .orderBy(asc(services.sortOrder), asc(services.name));
  const svcById = new Map(svcRows.map((s) => [s.id, s]));

  const contractIds = billable.map((c) => c.id);
  const csRows = contractIds.length
    ? await db.select().from(contractServices).where(inArray(contractServices.contractId, contractIds))
    : [];
  const csByContract = new Map<string, (typeof csRows)[number][]>();
  for (const cs of csRows) {
    if (!svcById.has(cs.serviceId)) continue; // dịch vụ không thuộc tòa → bỏ qua
    const list = csByContract.get(cs.contractId) ?? [];
    list.push(cs);
    csByContract.set(cs.contractId, list);
  }

  const readingRows = await db
    .select({
      id: meterReadings.id, roomId: meterReadings.roomId, serviceId: meterReadings.serviceId,
      previousValue: meterReadings.previousValue, currentValue: meterReadings.currentValue,
      readingDate: meterReadings.readingDate, recordedByName: users.name, updatedAt: meterReadings.updatedAt,
    })
    .from(meterReadings)
    .leftJoin(users, eq(users.id, meterReadings.recordedBy))
    .where(and(eq(meterReadings.buildingId, buildingId), eq(meterReadings.period, period)));
  const readingKey = (roomId: string, serviceId: string) => `${roomId}:${serviceId}`;
  const readings = new Map(readingRows.map((r) => [readingKey(r.roomId, r.serviceId), r]));

  // Chỉ số gần nhất TRƯỚC kỳ này (làm chỉ số cũ)
  const priorRows = await db
    .selectDistinctOn([meterReadings.roomId, meterReadings.serviceId], {
      roomId: meterReadings.roomId, serviceId: meterReadings.serviceId, period: meterReadings.period,
      currentValue: meterReadings.currentValue,
    })
    .from(meterReadings)
    .where(and(eq(meterReadings.buildingId, buildingId), lt(meterReadings.period, period)))
    .orderBy(meterReadings.roomId, meterReadings.serviceId, desc(meterReadings.period));
  const prior = new Map(priorRows.map((r) => [readingKey(r.roomId, r.serviceId), r]));

  // Lịch sử tiêu thụ 3 kỳ trước (cảnh báo bất thường)
  const histPeriods = [1, 2, 3].map((d) => shiftPeriod(period, -d));
  const histRows = await db
    .select({ roomId: meterReadings.roomId, serviceId: meterReadings.serviceId, previousValue: meterReadings.previousValue, currentValue: meterReadings.currentValue })
    .from(meterReadings)
    .where(and(eq(meterReadings.buildingId, buildingId), inArray(meterReadings.period, histPeriods)));
  const history = new Map<string, number[]>();
  for (const h of histRows) {
    const k = readingKey(h.roomId, h.serviceId);
    history.set(k, [...(history.get(k) ?? []), round2(h.currentValue - h.previousValue)]);
  }

  const invoiceRows = await db
    .select({ id: invoices.id, code: invoices.code, contractId: invoices.contractId, roomId: invoices.roomId, status: invoices.status })
    .from(invoices)
    .where(and(eq(invoices.buildingId, buildingId), eq(invoices.period, period), ne(invoices.status, "void")));
  const invoiceByContract = new Map(invoiceRows.map((i) => [i.contractId, i]));
  const invoicedRooms = new Set(invoiceRows.map((i) => i.roomId));

  /** Dịch vụ theo chỉ số (đang bật) mà HĐ đăng ký → cần ghi chỉ số. */
  const meteredServicesOf = (contractId: string) =>
    (csByContract.get(contractId) ?? [])
      .map((cs) => svcById.get(cs.serviceId)!)
      .filter((s) => s.kind === "metered" && s.active);

  /** HĐ được tính điện nước trong phòng (HĐ vào sau cùng nếu phòng có nhiều HĐ trong kỳ). */
  const meteredOwner = new Map<string, string>();
  for (const c of billable) meteredOwner.set(c.roomId, c.id); // đã sắp theo startDate tăng dần → HĐ sau ghi đè

  return {
    period, billable, services: svcRows, svcById, csByContract, readings, prior, history, invoiceRows,
    invoiceByContract, invoicedRooms, meteredServicesOf, meteredOwner, readingKey,
  };
}
export type PeriodContext = Awaited<ReturnType<typeof loadPeriodContext>>;

// ============================================================================
// Lưới ghi chỉ số
// ============================================================================

export type ReadingLine = {
  serviceId: string;
  serviceName: string;
  unit: string;
  /** Chỉ số cũ: current kỳ trước (khóa) hoặc đã lưu kỳ này, null = chưa có → cho nhập. */
  previous: number | null;
  previousLocked: boolean;
  current: number | null;
  avgUsage: number | null;
  recordedByName: string | null;
  readingDate: string | null;
};
export type ReadingRoom = {
  roomId: string;
  roomCode: string;
  floor: number;
  tenantName: string | null;
  locked: boolean;
  lines: ReadingLine[];
  done: boolean;
};

export function buildReadingRooms(ctx: PeriodContext): ReadingRoom[] {
  const byRoom = new Map<string, ReadingRoom>();
  for (const c of ctx.billable) {
    let room = byRoom.get(c.roomId);
    if (!room) {
      room = { roomId: c.roomId, roomCode: c.roomCode, floor: c.roomFloor, tenantName: c.tenantName, locked: ctx.invoicedRooms.has(c.roomId), lines: [], done: false };
      byRoom.set(c.roomId, room);
    } else {
      room.tenantName = c.tenantName; // HĐ sau cùng
    }
    for (const svc of ctx.meteredServicesOf(c.id)) {
      if (room.lines.some((l) => l.serviceId === svc.id)) continue;
      const key = ctx.readingKey(c.roomId, svc.id);
      const existing = ctx.readings.get(key);
      const prev = ctx.prior.get(key);
      room.lines.push({
        serviceId: svc.id,
        serviceName: svc.name,
        unit: svc.unit,
        previous: prev ? prev.currentValue : existing ? existing.previousValue : null,
        previousLocked: !!prev,
        current: existing ? existing.currentValue : null,
        avgUsage: averageUsage(ctx.history.get(key) ?? []),
        recordedByName: existing?.recordedByName ?? null,
        readingDate: existing?.readingDate ?? null,
      });
    }
  }
  const out = [...byRoom.values()].filter((r) => r.lines.length > 0);
  for (const r of out) {
    r.lines.sort((a, b) => (ctx.svcById.get(a.serviceId)?.sortOrder ?? 0) - (ctx.svcById.get(b.serviceId)?.sortOrder ?? 0));
    r.done = r.lines.every((l) => l.current !== null);
  }
  return out;
}

/** Lưới ghi chỉ số cho tòa + kỳ (null nếu ngoài phạm vi). */
export async function getReadingsGrid(user: SessionUser, buildingId: string, period: string) {
  const building = await getBuildingForUser(user, buildingId);
  if (!building || !isValidPeriod(period)) return null;
  const db = await getDb();
  const ctx = await loadPeriodContext(db, building.id, period);
  const rooms = buildReadingRooms(ctx);
  return { building, period, rooms, total: rooms.length, done: rooms.filter((r) => r.done).length };
}

// ============================================================================
// Tổng quan kỳ (trang /billing)
// ============================================================================

const BILLED: InvoiceStatus[] = ["issued", "partially_paid", "paid"];

export async function getPeriodSummary(db: Conn, buildingIds: string[] | "all-scope", period: string, extra?: SQL) {
  const where = and(
    eq(invoices.period, period),
    inArray(invoices.status, BILLED),
    buildingIds === "all-scope" ? undefined : inArray(invoices.buildingId, buildingIds.length ? buildingIds : ["00000000-0000-0000-0000-000000000000"]),
    extra,
  );
  const [row] = await db
    .select({
      count: sql<number>`count(*)`.mapWith(Number),
      receivable: num(sql`sum(${invoices.total})`),
      collected: num(sql`sum(${invoices.paidAmount})`),
      debtRooms: sql<number>`count(distinct ${invoices.roomId}) filter (where ${invoices.total} > ${invoices.paidAmount})`.mapWith(Number),
      paidCount: sql<number>`count(*) filter (where ${invoices.status} = 'paid')`.mapWith(Number),
    })
    .from(invoices)
    .where(where);
  const receivable = row?.receivable ?? 0;
  const collected = row?.collected ?? 0;
  return {
    count: row?.count ?? 0,
    paidCount: row?.paidCount ?? 0,
    receivable,
    collected,
    outstanding: Math.max(0, receivable - collected),
    rate: receivable > 0 ? collected / receivable : 0,
    debtRooms: row?.debtRooms ?? 0,
  };
}

export async function getBillingOverview(user: SessionUser, buildingId: string, period: string) {
  const building = await getBuildingForUser(user, buildingId);
  if (!building || !isValidPeriod(period)) return null;
  const db = await getDb();
  const ctx = await loadPeriodContext(db, building.id, period);
  const readingRooms = buildReadingRooms(ctx);
  const statusRows = await db
    .select({ status: invoices.status, count: sql<number>`count(*)`.mapWith(Number), total: num(sql`sum(${invoices.total})`) })
    .from(invoices)
    .where(and(eq(invoices.buildingId, building.id), eq(invoices.period, period)))
    .groupBy(invoices.status);
  const byStatus = Object.fromEntries(statusRows.map((r) => [r.status, r])) as Partial<Record<InvoiceStatus, { count: number; total: number }>>;
  const notInvoiced = ctx.billable.filter((c) => !ctx.invoiceByContract.has(c.id));
  const collection = await getPeriodSummary(db, [building.id], period);
  return {
    building,
    period,
    readings: { total: readingRooms.length, done: readingRooms.filter((r) => r.done).length },
    contracts: ctx.billable.length,
    notInvoiced: notInvoiced.map((c) => ({ contractId: c.id, roomCode: c.roomCode })),
    drafts: byStatus.draft?.count ?? 0,
    draftTotal: byStatus.draft?.total ?? 0,
    issued: (byStatus.issued?.count ?? 0) + (byStatus.partially_paid?.count ?? 0) + (byStatus.paid?.count ?? 0),
    voided: byStatus.void?.count ?? 0,
    collection,
  };
}

// ============================================================================
// Danh sách hóa đơn
// ============================================================================

export type InvoiceFilter = {
  buildingId?: string;
  period?: string;
  /** Trạng thái hóa đơn, hoặc "overdue" (quá hạn) / "unpaid" (còn nợ). */
  status?: InvoiceStatus | "overdue" | "unpaid";
  roomId?: string;
  page?: number;
  pageSize?: number;
  /** Sắp xếp: theo kỳ mới nhất (mặc định) hoặc theo hạn thanh toán cũ nhất. */
  orderBy?: "period" | "dueDate";
};

export const INVOICE_FILTER_STATUSES = ["draft", "issued", "partially_paid", "paid", "void", "overdue", "unpaid"] as const;

async function invoiceWhere(user: SessionUser, f: InvoiceFilter) {
  const today = todayISO();
  const status: SQL | undefined =
    f.status === "overdue"
      ? and(inArray(invoices.status, ["issued", "partially_paid"]), lt(invoices.dueDate, today), sql`${invoices.total} > ${invoices.paidAmount}`)
      : f.status === "unpaid"
        ? and(inArray(invoices.status, ["issued", "partially_paid"]), sql`${invoices.total} > ${invoices.paidAmount}`)
        : f.status ? eq(invoices.status, f.status) : undefined;
  return and(
    await scopeFilter(user, invoices.buildingId),
    isUuid(f.buildingId) ? eq(invoices.buildingId, f.buildingId) : undefined,
    isValidPeriod(f.period) ? eq(invoices.period, f.period) : undefined,
    isUuid(f.roomId) ? eq(invoices.roomId, f.roomId) : undefined,
    status,
  );
}

const invoiceListFields = {
  id: invoices.id, code: invoices.code, period: invoices.period, status: invoices.status,
  subtotal: invoices.subtotal, discount: invoices.discount,
  total: invoices.total, paidAmount: invoices.paidAmount, issueDate: invoices.issueDate, dueDate: invoices.dueDate,
  buildingId: invoices.buildingId, buildingCode: buildings.code, buildingName: buildings.name,
  roomId: invoices.roomId, roomCode: rooms.code, tenantName: tenants.fullName, note: invoices.note,
};

export async function listInvoices(user: SessionUser, f: InvoiceFilter = {}) {
  const db = await getDb();
  const where = await invoiceWhere(user, f);
  const pageSize = Math.min(Math.max(f.pageSize ?? 50, 1), 500);
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const rows = await db
    .select(invoiceListFields)
    .from(invoices)
    .innerJoin(rooms, eq(rooms.id, invoices.roomId))
    .innerJoin(buildings, eq(buildings.id, invoices.buildingId))
    .innerJoin(contracts, eq(contracts.id, invoices.contractId))
    .leftJoin(tenants, eq(tenants.id, contracts.primaryTenantId))
    .where(where)
    .orderBy(...(f.orderBy === "dueDate"
      ? [asc(invoices.dueDate), asc(buildings.code), asc(rooms.floor), asc(rooms.code)]
      : [desc(invoices.period), asc(buildings.code), asc(rooms.floor), asc(rooms.code), asc(invoices.code)]))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [agg] = await db
    .select({
      count: sql<number>`count(*)`.mapWith(Number),
      total: num(sql`sum(${invoices.total}) filter (where ${invoices.status} <> 'void')`),
      paid: num(sql`sum(${invoices.paidAmount}) filter (where ${invoices.status} <> 'void')`),
    })
    .from(invoices)
    .where(where);
  return { rows, page, pageSize, count: agg?.count ?? 0, sumTotal: agg?.total ?? 0, sumPaid: agg?.paid ?? 0 };
}

/** Công nợ quá hạn (mọi kỳ): đã phát hành, còn nợ, hạn < hôm nay. */
export async function listOverdue(user: SessionUser, f: { buildingId?: string; limit?: number } = {}) {
  return listInvoices(user, { buildingId: f.buildingId, status: "overdue", pageSize: f.limit ?? 100, orderBy: "dueDate" });
}

/** Dữ liệu xuất CSV: hóa đơn + tổng theo loại dòng. */
export async function listInvoicesForExport(user: SessionUser, f: { buildingId?: string; period?: string }) {
  const db = await getDb();
  const where = await invoiceWhere(user, f);
  const rows = await db
    .select({
      ...invoiceListFields,
      rent: num(sql`(select sum(${invoiceItems.amount}) from ${invoiceItems} where ${invoiceItems.invoiceId} = ${invoices.id} and ${invoiceItems.kind} = 'rent')`),
      service: num(sql`(select sum(${invoiceItems.amount}) from ${invoiceItems} where ${invoiceItems.invoiceId} = ${invoices.id} and ${invoiceItems.kind} = 'service')`),
      other: num(sql`(select sum(${invoiceItems.amount}) from ${invoiceItems} where ${invoiceItems.invoiceId} = ${invoices.id} and ${invoiceItems.kind} = 'other')`),
    })
    .from(invoices)
    .innerJoin(rooms, eq(rooms.id, invoices.roomId))
    .innerJoin(buildings, eq(buildings.id, invoices.buildingId))
    .innerJoin(contracts, eq(contracts.id, invoices.contractId))
    .leftJoin(tenants, eq(tenants.id, contracts.primaryTenantId))
    .where(where)
    .orderBy(desc(invoices.period), asc(buildings.code), asc(rooms.floor), asc(rooms.code), asc(invoices.code));
  return rows;
}

// ============================================================================
// Chi tiết hóa đơn
// ============================================================================

/** Chi tiết hóa đơn (null nếu không có hoặc ngoài phạm vi). */
export async function getInvoiceDetail(user: SessionUser, invoiceId: string) {
  if (!isUuid(invoiceId)) return null;
  const db = await getDb();
  const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
  if (!inv || !(await canAccessBuilding(user, inv.buildingId))) return null;
  const [[building], [room], [contract], items, paymentRows] = await Promise.all([
    db.select().from(buildings).where(eq(buildings.id, inv.buildingId)).limit(1),
    db.select({ id: rooms.id, code: rooms.code, floor: rooms.floor }).from(rooms).where(eq(rooms.id, inv.roomId)).limit(1),
    db.select({ id: contracts.id, code: contracts.code, startDate: contracts.startDate, moveOutDate: contracts.moveOutDate, rentAmount: contracts.rentAmount, occupants: contracts.occupants, tenantName: tenants.fullName })
      .from(contracts).leftJoin(tenants, eq(tenants.id, contracts.primaryTenantId)).where(eq(contracts.id, inv.contractId)).limit(1),
    db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, inv.id)).orderBy(asc(invoiceItems.sortOrder), asc(invoiceItems.id)),
    db.select({
      id: payments.id, amount: payments.amount, method: payments.method, paidAt: payments.paidAt, reference: payments.reference,
      note: payments.note, createdAt: payments.createdAt, recordedByName: users.name,
    }).from(payments).leftJoin(users, eq(users.id, payments.recordedBy)).where(eq(payments.invoiceId, inv.id)).orderBy(asc(payments.createdAt)),
  ]);
  const [creator] = inv.createdBy
    ? await db.select({ name: users.name }).from(users).where(eq(users.id, inv.createdBy)).limit(1)
    : [];
  return { invoice: inv, building, room, contract, items, payments: paymentRows, createdByName: creator?.name ?? null };
}
export type InvoiceDetail = NonNullable<Awaited<ReturnType<typeof getInvoiceDetail>>>;

// ============================================================================
// Bảng giá dịch vụ
// ============================================================================

export async function listServices(user: SessionUser, buildingId: string) {
  const building = await getBuildingForUser(user, buildingId);
  if (!building) return null;
  const db = await getDb();
  const rows = await db.select().from(services).where(eq(services.buildingId, building.id))
    .orderBy(asc(services.sortOrder), asc(services.name));
  return { building, services: rows };
}

// ============================================================================
// Khối hiển thị cho trang phòng / tòa / tổng quan
// ============================================================================

export async function getRoomBilling(user: SessionUser, roomId: string, buildingId: string) {
  if (!isUuid(roomId) || !isUuid(buildingId) || !(await canAccessBuilding(user, buildingId))) return null;
  const db = await getDb();
  const [room] = await db.select({ id: rooms.id, buildingId: rooms.buildingId }).from(rooms).where(eq(rooms.id, roomId)).limit(1);
  if (!room || room.buildingId !== buildingId) return null;
  const recent = await db
    .select({ id: invoices.id, code: invoices.code, period: invoices.period, status: invoices.status, total: invoices.total, paidAmount: invoices.paidAmount, dueDate: invoices.dueDate })
    .from(invoices)
    .where(and(eq(invoices.roomId, roomId), eq(invoices.buildingId, buildingId), ne(invoices.status, "void")))
    .orderBy(desc(invoices.period), desc(invoices.createdAt))
    .limit(6);
  const [debt] = await db
    .select({ amount: num(sql`sum(${invoices.total} - ${invoices.paidAmount})`), count: sql<number>`count(*)`.mapWith(Number) })
    .from(invoices)
    .where(and(eq(invoices.roomId, roomId), eq(invoices.buildingId, buildingId), inArray(invoices.status, ["issued", "partially_paid"])));
  const metered = await db.select().from(services)
    .where(and(eq(services.buildingId, buildingId), eq(services.kind, "metered")))
    .orderBy(asc(services.sortOrder));
  const elec = metered.find((s) => s.code === "dien") ?? metered[0];
  const [lastReading] = elec
    ? await db.select({ period: meterReadings.period, previousValue: meterReadings.previousValue, currentValue: meterReadings.currentValue, readingDate: meterReadings.readingDate })
      .from(meterReadings)
      .where(and(eq(meterReadings.roomId, roomId), eq(meterReadings.serviceId, elec.id)))
      .orderBy(desc(meterReadings.period)).limit(1)
    : [];
  return {
    recent,
    debt: { amount: debt?.amount ?? 0, count: debt?.count ?? 0 },
    lastReading: lastReading && elec ? { ...lastReading, serviceName: elec.name, unit: elec.unit } : null,
  };
}

/** Kỳ gần nhất có hóa đơn đã phát hành trong phạm vi user. */
export async function latestBilledPeriod(user: SessionUser, buildingId?: string): Promise<string | null> {
  const db = await getDb();
  const [row] = await db
    .select({ period: sql<string | null>`max(${invoices.period})` })
    .from(invoices)
    .where(and(await scopeFilter(user, invoices.buildingId), inArray(invoices.status, BILLED), buildingId ? eq(invoices.buildingId, buildingId) : undefined));
  return row?.period ?? null;
}

/** Số liệu thu tiền cho widget tổng quan. */
export async function getCollectionWidget(user: SessionUser) {
  const db = await getDb();
  const period = await latestBilledPeriod(user);
  const scope = await scopeFilter(user, invoices.buildingId);
  const summary = period ? await getPeriodSummary(db, "all-scope", period, scope) : null;
  const today = todayISO();
  const [overdue] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number), amount: num(sql`sum(${invoices.total} - ${invoices.paidAmount})`) })
    .from(invoices)
    .where(and(scope, inArray(invoices.status, ["issued", "partially_paid"]), lt(invoices.dueDate, today), sql`${invoices.total} > ${invoices.paidAmount}`));
  return { period, summary, overdue: { count: overdue?.count ?? 0, amount: overdue?.amount ?? 0 } };
}
