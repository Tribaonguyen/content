import "server-only";
import { and, asc, count, desc, eq, gt, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs, buildings, investors, rooms, sessions, userScopes, users, type Role } from "@/db/schema/core";
import { can, type SessionUser } from "@/core/auth/session";
import { accessibleBuildingIds, scopeFilter } from "@/core/scope";
import { canManageTarget, escapeLike, isUuid, scopeSummary } from "./logic";

/**
 * TRUY VẤN module Quản trị. Admin thấy tất cả; vai trò khác (nếu sau này được cấp user.manage/investor.manage)
 * chỉ thấy CĐT/tòa/người dùng nằm trong phạm vi của mình. KHÔNG BAO GIỜ trả về password_hash.
 */

/** CĐT người dùng được quản lý: admin = tất cả; vai trò khác = CĐT được cấp trọn phạm vi. */
export function accessibleInvestorIds(actor: SessionUser): string[] | "all" {
  return actor.role === "admin" ? "all" : actor.scope.investorIds;
}

export function canAccessInvestor(actor: SessionUser, investorId: string) {
  const ids = accessibleInvestorIds(actor);
  return ids === "all" || ids.includes(investorId);
}

// ───────────────────────── Phạm vi của user (dùng chung) ─────────────────────────

export type ScopeRow = {
  userId: string;
  investorId: string | null;
  investorCode: string | null;
  investorName: string | null;
  buildingId: string | null;
  buildingCode: string | null;
  buildingName: string | null;
  buildingInvestorId: string | null;
};

async function scopesOf(userIds: string[]): Promise<ScopeRow[]> {
  if (userIds.length === 0) return [];
  const db = await getDb();
  return db
    .select({
      userId: userScopes.userId,
      investorId: userScopes.investorId,
      investorCode: investors.code,
      investorName: investors.name,
      buildingId: userScopes.buildingId,
      buildingCode: buildings.code,
      buildingName: buildings.name,
      buildingInvestorId: buildings.investorId,
    })
    .from(userScopes)
    .leftJoin(investors, eq(investors.id, userScopes.investorId))
    .leftJoin(buildings, eq(buildings.id, userScopes.buildingId))
    .where(inArray(userScopes.userId, userIds))
    .orderBy(asc(investors.code), asc(buildings.code));
}

const idsOf = (rows: ScopeRow[]) => ({
  investorIds: rows.flatMap((r) => (r.investorId ? [r.investorId] : [])),
  buildingIds: rows.flatMap((r) => (r.buildingId ? [r.buildingId] : [])),
});

// ───────────────────────── Chủ đầu tư ─────────────────────────

export async function listInvestors(actor: SessionUser, f: { includeArchived?: boolean } = {}) {
  if (!can(actor, "investor.manage")) return [];
  const allowed = accessibleInvestorIds(actor);
  if (allowed !== "all" && allowed.length === 0) return [];
  const db = await getDb();
  const rows = await db
    .select({
      id: investors.id, code: investors.code, name: investors.name, phone: investors.phone,
      email: investors.email, archivedAt: investors.archivedAt,
    })
    .from(investors)
    .where(and(
      allowed === "all" ? undefined : inArray(investors.id, allowed),
      f.includeArchived ? undefined : isNull(investors.archivedAt),
    ))
    .orderBy(asc(investors.code));
  const ids = rows.map((r) => r.id);
  if (ids.length === 0) return [];

  const [bCounts, rCounts, scoped] = await Promise.all([
    db.select({ investorId: buildings.investorId, n: count() })
      .from(buildings)
      .where(and(inArray(buildings.investorId, ids), isNull(buildings.archivedAt)))
      .groupBy(buildings.investorId),
    db.select({ investorId: buildings.investorId, n: count(rooms.id) })
      .from(rooms)
      .innerJoin(buildings, eq(buildings.id, rooms.buildingId))
      .where(and(inArray(buildings.investorId, ids), isNull(buildings.archivedAt), isNull(rooms.archivedAt)))
      .groupBy(buildings.investorId),
    db.select({ userId: userScopes.userId, investorId: userScopes.investorId, bInvestorId: buildings.investorId })
      .from(userScopes)
      .innerJoin(users, and(eq(users.id, userScopes.userId), eq(users.active, true)))
      .leftJoin(buildings, eq(buildings.id, userScopes.buildingId))
      .where(or(inArray(userScopes.investorId, ids), inArray(buildings.investorId, ids))),
  ]);
  const bMap = new Map(bCounts.map((r) => [r.investorId, Number(r.n)]));
  const rMap = new Map(rCounts.map((r) => [r.investorId, Number(r.n)]));
  const uMap = new Map<string, Set<string>>();
  for (const s of scoped) {
    const inv = s.investorId ?? s.bInvestorId;
    if (!inv) continue;
    if (!uMap.has(inv)) uMap.set(inv, new Set());
    uMap.get(inv)!.add(s.userId);
  }
  return rows.map((r) => ({
    ...r,
    buildingCount: bMap.get(r.id) ?? 0,
    roomCount: rMap.get(r.id) ?? 0,
    userCount: uMap.get(r.id)?.size ?? 0,
  }));
}

export async function getInvestorDetail(actor: SessionUser, id: string) {
  if (!can(actor, "investor.manage") || !isUuid(id) || !canAccessInvestor(actor, id)) return null;
  const db = await getDb();
  const [investor] = await db.select().from(investors).where(eq(investors.id, id)).limit(1);
  if (!investor) return null;

  const blds = await db
    .select({
      id: buildings.id, code: buildings.code, name: buildings.name, address: buildings.address,
      propertyType: buildings.propertyType, archivedAt: buildings.archivedAt,
      roomCount: sql<number>`(select count(*)::int from ${rooms} where ${rooms.buildingId} = ${buildings.id} and ${rooms.archivedAt} is null)`,
    })
    .from(buildings)
    .where(and(eq(buildings.investorId, id), await scopeFilter(actor, buildings.id)))
    .orderBy(asc(buildings.code));

  const buildingIds = blds.map((b) => b.id);
  const scoped = await db
    .select({
      id: users.id, name: users.name, email: users.email, role: users.role, active: users.active,
      viaInvestor: userScopes.investorId, buildingId: userScopes.buildingId,
    })
    .from(userScopes)
    .innerJoin(users, eq(users.id, userScopes.userId))
    .where(or(eq(userScopes.investorId, id), buildingIds.length ? inArray(userScopes.buildingId, buildingIds) : undefined))
    .orderBy(asc(users.name));
  const codeById = new Map(blds.map((b) => [b.id, b.code]));
  const byUser = new Map<string, { id: string; name: string; email: string; role: Role; active: boolean; via: string[] }>();
  for (const s of scoped) {
    const u = byUser.get(s.id) ?? { id: s.id, name: s.name, email: s.email, role: s.role, active: s.active, via: [] };
    u.via.push(s.viaInvestor ? "Toàn bộ CĐT" : `Tòa ${codeById.get(s.buildingId ?? "") ?? "?"}`);
    byUser.set(s.id, u);
  }

  return {
    investor,
    buildings: blds,
    activeBuildingCount: blds.filter((b) => !b.archivedAt).length,
    users: [...byUser.values()],
  };
}

// ───────────────────────── Người dùng ─────────────────────────

export type UserListFilter = { q?: string; role?: Role; status?: "active" | "locked" };

export async function listUsers(actor: SessionUser, f: UserListFilter = {}) {
  if (!can(actor, "user.manage")) return [];
  const db = await getDb();
  const q = f.q?.trim();
  const like = q ? `%${escapeLike(q)}%` : undefined;
  const rows = await db
    .select({
      id: users.id, name: users.name, email: users.email, phone: users.phone,
      role: users.role, active: users.active, createdAt: users.createdAt,
    })
    .from(users)
    .where(and(
      f.role ? eq(users.role, f.role) : undefined,
      f.status === "active" ? eq(users.active, true) : f.status === "locked" ? eq(users.active, false) : undefined,
      like ? or(ilike(users.name, like), ilike(users.email, like), ilike(users.phone, like)) : undefined,
    ))
    .orderBy(asc(users.name));

  const scopes = await scopesOf(rows.map((r) => r.id));
  const byUser = new Map<string, ScopeRow[]>();
  for (const s of scopes) byUser.set(s.userId, [...(byUser.get(s.userId) ?? []), s]);
  const actorBuildings = actor.role === "admin" ? "all" : await accessibleBuildingIds(actor);

  return rows
    .map((r) => {
      const sc = byUser.get(r.id) ?? [];
      return { ...r, ...idsOf(sc), scopeLabels: scopeSummary(r.role, sc) };
    })
    .filter((r) => canManageTarget(actor, actorBuildings, r));
}

export async function getUserDetail(actor: SessionUser, id: string) {
  if (!can(actor, "user.manage") || !isUuid(id)) return null;
  const db = await getDb();
  const [u] = await db
    .select({
      id: users.id, name: users.name, email: users.email, phone: users.phone,
      role: users.role, active: users.active, createdAt: users.createdAt, mustChangePassword: users.mustChangePassword,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!u) return null;
  const sc = await scopesOf([id]);
  const ids = idsOf(sc);
  const actorBuildings = actor.role === "admin" ? "all" : await accessibleBuildingIds(actor);
  if (!canManageTarget(actor, actorBuildings, { ...u, ...ids })) return null;

  const [[sess], history] = await Promise.all([
    db.select({ n: count() }).from(sessions).where(and(eq(sessions.userId, id), gt(sessions.expiresAt, new Date()))),
    db.select({
      id: auditLogs.id, action: auditLogs.action, data: auditLogs.data, createdAt: auditLogs.createdAt,
      actorName: users.name,
    })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.userId))
      .where(and(eq(auditLogs.entityType, "user"), eq(auditLogs.entityId, id)))
      .orderBy(desc(auditLogs.createdAt))
      .limit(20),
  ]);

  return {
    user: u,
    scope: ids,
    scopeLabels: scopeSummary(u.role, sc),
    activeSessions: Number(sess?.n ?? 0),
    history,
  };
}

/** Lựa chọn phạm vi: CĐT đang hoạt động + tòa đang hoạt động (trong phạm vi người thao tác). */
export async function scopeOptions(actor: SessionUser) {
  if (!can(actor, "user.manage")) return [];
  const db = await getDb();
  const allowedInv = accessibleInvestorIds(actor);
  const bFilter = await scopeFilter(actor, buildings.id);
  const [invs, blds] = await Promise.all([
    db.select({ id: investors.id, code: investors.code, name: investors.name })
      .from(investors)
      .where(isNull(investors.archivedAt))
      .orderBy(asc(investors.code)),
    db.select({ id: buildings.id, code: buildings.code, name: buildings.name, investorId: buildings.investorId })
      .from(buildings)
      .where(and(isNull(buildings.archivedAt), bFilter))
      .orderBy(asc(buildings.code)),
  ]);
  return invs
    .map((i) => ({
      ...i,
      // Người thao tác không phải admin chỉ được cấp CĐT nằm trọn trong phạm vi của mình
      selectable: allowedInv === "all" || allowedInv.includes(i.id),
      buildings: blds.filter((b) => b.investorId === i.id).map(({ id, code, name }) => ({ id, code, name })),
    }))
    .filter((i) => i.selectable || i.buildings.length > 0);
}

// ───────────────────────── Nhật ký kiểm toán ─────────────────────────

export type AuditFilter = { action?: string; entityType?: string; userId?: string };

/** Bản ghi có building_id chỉ hiện khi trong phạm vi; bản ghi không gắn tòa (người dùng, CĐT...) chỉ admin thấy. */
async function auditScope(actor: SessionUser) {
  if (actor.role === "admin") return undefined;
  return and(isNotNull(auditLogs.buildingId), await scopeFilter(actor, auditLogs.buildingId));
}

export async function listAuditLogs(actor: SessionUser, f: AuditFilter = {}, limit = 200) {
  if (!can(actor, "user.manage")) return [];
  const db = await getDb();
  return db
    .select({
      id: auditLogs.id, createdAt: auditLogs.createdAt, action: auditLogs.action,
      entityType: auditLogs.entityType, entityId: auditLogs.entityId, buildingId: auditLogs.buildingId,
      data: auditLogs.data, userId: auditLogs.userId, userName: users.name, userEmail: users.email,
      buildingCode: buildings.code, buildingName: buildings.name,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.userId))
    .leftJoin(buildings, eq(buildings.id, auditLogs.buildingId))
    .where(and(
      await auditScope(actor),
      f.action ? eq(auditLogs.action, f.action) : undefined,
      f.entityType ? eq(auditLogs.entityType, f.entityType) : undefined,
      f.userId && isUuid(f.userId) ? eq(auditLogs.userId, f.userId) : undefined,
    ))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);
}

export async function auditFilterOptions(actor: SessionUser) {
  if (!can(actor, "user.manage")) return { actions: [], entityTypes: [], actors: [] };
  const db = await getDb();
  const where = await auditScope(actor);
  const [actions, entityTypes, actors] = await Promise.all([
    db.selectDistinct({ v: auditLogs.action }).from(auditLogs).where(where).orderBy(asc(auditLogs.action)),
    db.selectDistinct({ v: auditLogs.entityType }).from(auditLogs).where(where).orderBy(asc(auditLogs.entityType)),
    db.selectDistinct({ id: users.id, name: users.name })
      .from(auditLogs)
      .innerJoin(users, eq(users.id, auditLogs.userId))
      .where(where)
      .orderBy(asc(users.name)),
  ]);
  return { actions: actions.map((a) => a.v), entityTypes: entityTypes.map((e) => e.v), actors };
}

// ───────────────────────── Tổng quan ─────────────────────────

export async function settingsOverview(actor: SessionUser) {
  const db = await getDb();
  const allowedInv = accessibleInvestorIds(actor);
  const [invs, userRows, [sess]] = await Promise.all([
    actor.role === "admin" || (allowedInv !== "all" && allowedInv.length)
      ? db.select({ n: count() }).from(investors).where(and(
        isNull(investors.archivedAt),
        allowedInv === "all" ? undefined : inArray(investors.id, allowedInv),
      ))
      : Promise.resolve([{ n: 0 }]),
    listUsers(actor),
    db.select({ n: count() }).from(sessions).where(gt(sessions.expiresAt, new Date())),
  ]);
  return {
    investors: Number(invs[0]?.n ?? 0),
    activeUsers: userRows.filter((u) => u.active).length,
    lockedUsers: userRows.filter((u) => !u.active).length,
    activeSessions: actor.role === "admin" ? Number(sess?.n ?? 0) : null,
  };
}
