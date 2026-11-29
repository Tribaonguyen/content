/**
 * TRANG CHỦ THEO VAI — số liệu gọn cho Chủ nhà / Quản lý / Kế toán / Admin.
 * Mọi truy vấn lọc theo PHẠM VI (scopeFilter) của user. Chỉ đọc.
 */
import "server-only";
import { and, asc, desc, eq, exists, gt, gte, inArray, isNotNull, isNull, lt, lte, ne, notExists, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { buildings, rooms, type RoomStatus } from "@/db/schema/core";
import { contracts, tenants } from "@/db/schema/customers";
import { invoices } from "@/db/schema/billing";
import { logbookEntries } from "@/db/schema/logbook";
import { deals, roomHolds } from "@/db/schema/sales";
import { can, type SessionUser } from "@/core/auth/session";
import { scopeFilter } from "@/core/scope";
import { periodRange, shiftPeriod, todayISO } from "@/core/format";

const LIST = 5;
const SEVERITY_RANK = sql`case ${logbookEntries.severity} when 'critical' then 0 when 'high' then 1 when 'normal' then 2 else 3 end`;

export type HomeOverview = Awaited<ReturnType<typeof getHomeOverview>>;

/**
 * Kỳ bill "tháng này" = kỳ của tháng trước (phát hành đầu tháng này, theo quy ước hóa đơn).
 */
export function billingPeriodFor(today: string) {
  return shiftPeriod(today.slice(0, 7), -1);
}

export async function getHomeOverview(user: SessionUser, today = todayISO()) {
  const db = await getDb();
  const month = periodRange(today.slice(0, 7));
  const billPeriod = billingPeriodFor(today);
  const billRange = periodRange(billPeriod);

  // ── Tòa trong phạm vi (để link thẳng khi chỉ có 1 tòa)
  const bScope = await scopeFilter(user, buildings.id);
  const blds = await db.select({ id: buildings.id }).from(buildings).where(and(isNull(buildings.archivedAt), bScope));

  // ── Phòng
  const rScope = await scopeFilter(user, rooms.buildingId);
  const liveRoom = and(rScope, isNull(rooms.archivedAt), isNull(buildings.archivedAt));
  const statusRows = can(user, "room.view")
    ? await db.select({ status: rooms.status, n: sql<number>`count(*)::int` })
      .from(rooms).innerJoin(buildings, eq(buildings.id, rooms.buildingId)).where(liveRoom).groupBy(rooms.status)
    : [];
  const roomCounts: Record<RoomStatus, number> = { vacant: 0, notice: 0, reserved: 0, occupied: 0, maintenance: 0 };
  for (const r of statusRows) roomCounts[r.status] = Number(r.n);
  const totalRooms = Object.values(roomCounts).reduce((s, n) => s + n, 0);
  const vacantRooms = can(user, "room.view")
    ? await db.select({
      id: rooms.id, code: rooms.code, status: rooms.status, listPrice: rooms.listPrice, availableFrom: rooms.availableFrom,
      buildingId: buildings.id, buildingCode: buildings.code,
    })
      .from(rooms).innerJoin(buildings, eq(buildings.id, rooms.buildingId))
      .where(and(liveRoom, inArray(rooms.status, ["vacant", "notice"])))
      .orderBy(sql`case ${rooms.status} when 'vacant' then 0 else 1 end`, asc(buildings.code), asc(rooms.code))
      .limit(LIST)
    : [];

  // ── Sự cố đang mở (không tính dòng mốc xử lý con)
  const lScope = await scopeFilter(user, logbookEntries.buildingId);
  const openIssue = and(lScope, inArray(logbookEntries.status, ["open", "in_progress"]),
    or(isNull(logbookEntries.refType), ne(logbookEntries.refType, "logbook_entry")));
  let issueCount = 0;
  let urgentIssues = 0;
  let issues: { id: string; title: string; severity: string; status: string | null; roomCode: string | null; buildingCode: string }[] = [];
  if (can(user, "logbook.view")) {
    const [c] = await db.select({
      n: sql<number>`count(*)::int`,
      urgent: sql<number>`count(*) filter (where ${logbookEntries.severity} in ('high','critical'))::int`,
    }).from(logbookEntries).where(openIssue);
    issueCount = Number(c?.n ?? 0);
    urgentIssues = Number(c?.urgent ?? 0);
    issues = await db.select({
      id: logbookEntries.id, title: logbookEntries.title, severity: logbookEntries.severity, status: logbookEntries.status,
      roomCode: rooms.code, buildingCode: buildings.code,
    })
      .from(logbookEntries)
      .innerJoin(buildings, eq(buildings.id, logbookEntries.buildingId))
      .leftJoin(rooms, eq(rooms.id, logbookEntries.roomId))
      .where(openIssue)
      .orderBy(SEVERITY_RANK, desc(logbookEntries.occurredAt))
      .limit(LIST);
  }

  // ── Khách vào / ra tháng này
  const cScope = await scopeFilter(user, contracts.buildingId);
  let movesIn = 0;
  let movesOut = 0;
  let moves: { id: string; kind: "in" | "out"; date: string | null; roomCode: string; buildingCode: string; tenantName: string }[] = [];
  if (can(user, "contract.view")) {
    const inCond = and(cScope, ne(contracts.status, "cancelled"), gte(contracts.startDate, month.start), lte(contracts.startDate, month.end));
    // Ra: đã trả phòng trong tháng, hoặc đang báo trả & ngày trống dự kiến trong tháng
    const outCond = and(cScope, or(
      and(eq(contracts.status, "ended"), gte(contracts.moveOutDate, month.start), lte(contracts.moveOutDate, month.end)),
      and(eq(contracts.status, "active"), isNotNull(contracts.noticeDate), gte(rooms.availableFrom, month.start), lte(rooms.availableFrom, month.end)),
    ));
    const base = () => db.select({
      id: contracts.id, startDate: contracts.startDate, moveOutDate: contracts.moveOutDate, availableFrom: rooms.availableFrom,
      roomCode: rooms.code, buildingCode: buildings.code, tenantName: tenants.fullName,
    })
      .from(contracts)
      .innerJoin(rooms, eq(rooms.id, contracts.roomId))
      .innerJoin(buildings, eq(buildings.id, contracts.buildingId))
      .innerJoin(tenants, eq(tenants.id, contracts.primaryTenantId));
    const [ins, outs] = await Promise.all([
      base().where(inCond).orderBy(asc(contracts.startDate)),
      base().where(outCond).orderBy(asc(sql`coalesce(${contracts.moveOutDate}::text, ${rooms.availableFrom})`)),
    ]);
    movesIn = ins.length;
    movesOut = outs.length;
    moves = [
      ...ins.map((c) => ({ id: c.id, kind: "in" as const, date: c.startDate, roomCode: c.roomCode, buildingCode: c.buildingCode, tenantName: c.tenantName })),
      ...outs.map((c) => ({ id: c.id, kind: "out" as const, date: c.moveOutDate ?? c.availableFrom, roomCode: c.roomCode, buildingCode: c.buildingCode, tenantName: c.tenantName })),
    ]
      // ưu tiên việc sắp tới (từ hôm nay), rồi theo ngày
      .sort((a, b) => Number((a.date ?? "") < today) - Number((b.date ?? "") < today) || (a.date ?? "").localeCompare(b.date ?? ""))
      .slice(0, LIST);
  }

  // ── Bill kỳ tháng trước (phát hành tháng này)
  let bills = { period: billPeriod, notCreated: 0, draft: 0, unpaid: 0, debt: 0, overdue: 0 };
  let overdueList: { id: string; code: string; roomCode: string; buildingCode: string; remaining: number; dueDate: string | null }[] = [];
  if (can(user, "invoice.view")) {
    const iScope = await scopeFilter(user, invoices.buildingId);
    // HĐ có ở trong kỳ nhưng chưa có hóa đơn (không tính hóa đơn đã hủy)
    const [nc] = await db.select({ n: sql<number>`count(*)::int` }).from(contracts).where(and(
      cScope, ne(contracts.status, "cancelled"), lte(contracts.startDate, billRange.end),
      or(isNull(contracts.moveOutDate), gte(contracts.moveOutDate, billRange.start)),
      notExists(db.select({ x: sql`1` }).from(invoices).where(and(
        eq(invoices.contractId, contracts.id), eq(invoices.period, billPeriod), ne(invoices.status, "void"),
      ))),
    ));
    const [pc] = await db.select({
      draft: sql<number>`count(*) filter (where ${invoices.status} = 'draft')::int`,
      unpaid: sql<number>`count(*) filter (where ${invoices.status} in ('issued','partially_paid'))::int`,
    }).from(invoices).where(and(iScope, eq(invoices.period, billPeriod)));
    const unpaidAll = and(iScope, inArray(invoices.status, ["issued", "partially_paid"]));
    const [debt] = await db.select({
      debt: sql<string>`coalesce(sum(${invoices.total} - ${invoices.paidAmount}), 0)`,
      overdue: sql<number>`count(*) filter (where ${invoices.dueDate} < ${today})::int`,
    }).from(invoices).where(unpaidAll);
    bills = {
      period: billPeriod, notCreated: Number(nc?.n ?? 0), draft: Number(pc?.draft ?? 0), unpaid: Number(pc?.unpaid ?? 0),
      debt: Number(debt?.debt ?? 0), overdue: Number(debt?.overdue ?? 0),
    };
    overdueList = (await db.select({
      id: invoices.id, code: invoices.code, total: invoices.total, paidAmount: invoices.paidAmount, dueDate: invoices.dueDate,
      roomCode: rooms.code, buildingCode: buildings.code,
    })
      .from(invoices)
      .innerJoin(rooms, eq(rooms.id, invoices.roomId))
      .innerJoin(buildings, eq(buildings.id, invoices.buildingId))
      .where(and(unpaidAll, lt(invoices.dueDate, today)))
      .orderBy(asc(invoices.dueDate))
      .limit(LIST)).map((r) => ({ ...r, remaining: r.total - r.paidAmount }));
  }

  return {
    today, billPeriod,
    buildingIds: blds.map((b) => b.id),
    rooms: { counts: roomCounts, total: totalRooms, list: vacantRooms },
    issues: { count: issueCount, urgent: urgentIssues, list: issues },
    moves: { in: movesIn, out: movesOut, list: moves },
    bills, overdueList,
  };
}

/** Hàng "Sale" cho admin/quản lý: phòng đang giữ chỗ (hold còn hạn) + số chốt tháng này. */
export async function getHomeSales(user: SessionUser, today = todayISO(), now = new Date()) {
  if (!can(user, "deal.view") && !can(user, "sales.view")) return null;
  const db = await getDb();
  const month = periodRange(today.slice(0, 7));
  // Phòng giữ chỗ = trạng thái "Giữ chỗ/đã cọc" HOẶC đang có lượt giữ chỗ của sale còn hạn
  const [h] = await db.select({ n: sql<number>`count(*)::int` }).from(rooms).where(and(
    await scopeFilter(user, rooms.buildingId), isNull(rooms.archivedAt),
    or(eq(rooms.status, "reserved"), exists(db.select({ x: sql`1` }).from(roomHolds).where(and(
      eq(roomHolds.roomId, rooms.id), isNull(roomHolds.releasedAt), gt(roomHolds.expiresAt, now),
    )))),
  ));
  // Chốt nguồn ngoài không gắn tòa: chỉ admin thấy (scopeFilter admin = không lọc)
  const dScope = await scopeFilter(user, deals.buildingId);
  const [d] = await db.select({ n: sql<number>`count(*)::int`, commission: sql<string>`coalesce(sum(${deals.commissionAmount}), 0)` })
    .from(deals).where(and(dScope, ne(deals.status, "cancelled"), gte(deals.closedAt, month.start), lte(deals.closedAt, month.end)));
  return {
    held: Number(h?.n ?? 0),
    dealsThisMonth: Number(d?.n ?? 0),
    commission: Number(d?.commission ?? 0),
  };
}
