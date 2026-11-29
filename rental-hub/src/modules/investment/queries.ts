/**
 * MODULE KẾ HOẠCH ĐẦU TƯ — truy vấn (server-only).
 *
 * PHẠM VI DỰ ÁN (dự án không bắt buộc gắn tòa nên không lọc thuần theo building_id):
 *  - admin: thấy hết;
 *  - người khác: dự án có investorId mà canAccessInvestor = true, HOẶC buildingId trong phạm vi, HOẶC do chính họ tạo.
 * Mọi hàm đọc theo id trả null khi ngoài phạm vi (trang gọi notFound()).
 */
import "server-only";
import { and, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { buildings, investors, rooms } from "@/db/schema/core";
import { invoices, payments } from "@/db/schema/billing";
import { investmentExpenses, investmentProjects } from "@/db/schema/investment";
import type { SessionUser } from "@/core/auth/session";
import { accessibleBuildingIds, canAccessBuilding, canAccessInvestor, scopeFilter } from "@/core/scope";
import { readSummary } from "./model";

export const isUuid = (s: string | null | undefined): s is string =>
  !!s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export type ProjectRow = typeof investmentProjects.$inferSelect;

/** CĐT user được làm việc (giống canAccessInvestor): CĐT được cấp + CĐT của các tòa trong phạm vi. */
export async function accessibleInvestorIds(user: SessionUser): Promise<string[] | "all"> {
  if (user.role === "admin") return "all";
  const ids = new Set(user.scope.investorIds);
  const bIds = await accessibleBuildingIds(user);
  if (bIds === "all") return "all";
  if (bIds.length) {
    const db = await getDb();
    const rows = await db.selectDistinct({ investorId: buildings.investorId }).from(buildings).where(inArray(buildings.id, bIds));
    for (const r of rows) ids.add(r.investorId);
  }
  return [...ids];
}

/** Điều kiện WHERE phạm vi dự án (undefined = admin, không lọc). */
export async function projectScopeFilter(user: SessionUser): Promise<SQL | undefined> {
  if (user.role === "admin") return undefined;
  const [invIds, bIds] = await Promise.all([accessibleInvestorIds(user), accessibleBuildingIds(user)]);
  if (invIds === "all" || bIds === "all") return undefined;
  const conds: SQL[] = [eq(investmentProjects.createdBy, user.id)];
  if (invIds.length) conds.push(inArray(investmentProjects.investorId, invIds));
  if (bIds.length) conds.push(inArray(investmentProjects.buildingId, bIds));
  return or(...conds);
}

/** Kiểm tra 1 dự án cụ thể có trong phạm vi user không. */
export async function canAccessProject(user: SessionUser, p: Pick<ProjectRow, "investorId" | "buildingId" | "createdBy">): Promise<boolean> {
  if (user.role === "admin") return true;
  if (p.createdBy && p.createdBy === user.id) return true;
  if (p.investorId && (await canAccessInvestor(user, p.investorId))) return true;
  if (p.buildingId && (await canAccessBuilding(user, p.buildingId))) return true;
  return false;
}

export type ProjectListItem = Awaited<ReturnType<typeof listProjects>>[number];

export async function listProjects(user: SessionUser, f: { status?: string; investorId?: string } = {}) {
  const db = await getDb();
  const rows = await db
    .select({
      id: investmentProjects.id, code: investmentProjects.code, name: investmentProjects.name, model: investmentProjects.model,
      status: investmentProjects.status, investorId: investmentProjects.investorId, buildingId: investmentProjects.buildingId,
      address: investmentProjects.address, summary: investmentProjects.summary, updatedAt: investmentProjects.updatedAt,
      investorName: investors.name, buildingName: buildings.name,
    })
    .from(investmentProjects)
    .leftJoin(investors, eq(investors.id, investmentProjects.investorId))
    .leftJoin(buildings, eq(buildings.id, investmentProjects.buildingId))
    .where(and(
      isNull(investmentProjects.archivedAt),
      await projectScopeFilter(user),
      f.status ? eq(investmentProjects.status, f.status) : undefined,
      f.investorId && isUuid(f.investorId) ? eq(investmentProjects.investorId, f.investorId) : undefined,
    ))
    .orderBy(desc(investmentProjects.updatedAt));
  return rows.map((r) => ({ ...r, summary: readSummary(r.summary) }));
}

/** Chi tiết dự án (kèm tên CĐT/tòa) hoặc null nếu không tồn tại / ngoài phạm vi. */
export async function getProject(user: SessionUser, id: string) {
  if (!isUuid(id)) return null;
  const db = await getDb();
  const [row] = await db
    .select({ project: investmentProjects, investorName: investors.name, buildingName: buildings.name, buildingCode: buildings.code })
    .from(investmentProjects)
    .leftJoin(investors, eq(investors.id, investmentProjects.investorId))
    .leftJoin(buildings, eq(buildings.id, investmentProjects.buildingId))
    .where(eq(investmentProjects.id, id))
    .limit(1);
  if (!row || !(await canAccessProject(user, row.project))) return null;
  return row;
}

/** Khoản chi thực tế của dự án (đã kiểm tra phạm vi dự án). */
export async function listExpenses(user: SessionUser, projectId: string) {
  const p = await getProject(user, projectId);
  if (!p) return null;
  const db = await getDb();
  return db.select().from(investmentExpenses).where(eq(investmentExpenses.projectId, projectId))
    .orderBy(desc(investmentExpenses.spentAt), desc(investmentExpenses.createdAt));
}

/** Lựa chọn CĐT / tòa trong phạm vi cho form. */
export async function listInvestorOptions(user: SessionUser) {
  const db = await getDb();
  const ids = await accessibleInvestorIds(user);
  if (ids !== "all" && ids.length === 0) return [];
  return db.select({ id: investors.id, name: investors.name }).from(investors)
    .where(and(isNull(investors.archivedAt), ids === "all" ? undefined : inArray(investors.id, ids)))
    .orderBy(investors.name);
}

export async function listBuildingOptions(user: SessionUser) {
  const db = await getDb();
  return db
    .select({ id: buildings.id, name: buildings.name, code: buildings.code, investorId: buildings.investorId, districtOld: buildings.districtOld, marketZone: buildings.marketZone, address: buildings.address })
    .from(buildings)
    .where(and(isNull(buildings.archivedAt), await scopeFilter(user, buildings.id)))
    .orderBy(buildings.name);
}

/**
 * KẾ HOẠCH vs THỰC TẾ (chỉ đọc): doanh thu đã lập hóa đơn & đã thu theo kỳ của tòa gắn với dự án,
 * lấp đầy hiện tại từ rooms. Trả null nếu dự án không gắn tòa hoặc user không có phạm vi tòa đó.
 */
export async function getBuildingActuals(user: SessionUser, buildingId: string | null) {
  if (!buildingId || !(await canAccessBuilding(user, buildingId))) return null;
  const db = await getDb();
  const scope = await scopeFilter(user, invoices.buildingId);
  const inv = await db
    .select({ period: invoices.period, invoiced: sql<string>`coalesce(sum(${invoices.total}), 0)` })
    .from(invoices)
    .where(and(scope, eq(invoices.buildingId, buildingId), inArray(invoices.status, ["issued", "partially_paid", "paid"])))
    .groupBy(invoices.period);
  const pay = await db
    .select({ period: invoices.period, collected: sql<string>`coalesce(sum(${payments.amount}), 0)` })
    .from(payments)
    .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
    .where(and(await scopeFilter(user, payments.buildingId), eq(payments.buildingId, buildingId), inArray(invoices.status, ["issued", "partially_paid", "paid"])))
    .groupBy(invoices.period);
  const map = new Map<string, { period: string; invoiced: number; collected: number }>();
  for (const r of inv) map.set(r.period, { period: r.period, invoiced: Number(r.invoiced), collected: 0 });
  for (const r of pay) {
    const e = map.get(r.period) ?? { period: r.period, invoiced: 0, collected: 0 };
    e.collected = Number(r.collected);
    map.set(r.period, e);
  }
  const roomRows = await db
    .select({ status: rooms.status, n: sql<number>`count(*)::int` })
    .from(rooms)
    .where(and(await scopeFilter(user, rooms.buildingId), eq(rooms.buildingId, buildingId), isNull(rooms.archivedAt)))
    .groupBy(rooms.status);
  const total = roomRows.reduce((s, r) => s + Number(r.n), 0);
  const occupied = roomRows.filter((r) => r.status === "occupied" || r.status === "notice").reduce((s, r) => s + Number(r.n), 0);
  return {
    periods: [...map.values()].sort((a, b) => a.period.localeCompare(b.period)),
    rooms: { total, occupied, occupancy: total > 0 ? occupied / total : null },
  };
}

/** Widget tổng quan: số dự án theo trạng thái + 3 dự án cập nhật gần nhất. */
export async function getInvestmentWidget(user: SessionUser) {
  const list = await listProjects(user);
  const byStatus: Record<string, number> = {};
  for (const p of list) byStatus[p.status] = (byStatus[p.status] ?? 0) + 1;
  return { total: list.length, byStatus, recent: list.slice(0, 3) };
}
