import "server-only";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import { attachments, buildings, rooms, users, userScopes } from "@/db/schema/core";
import { logbookEntries, type LogCategory, type LogSeverity, type LogStatus } from "@/db/schema/logbook";
import type { SessionUser } from "@/core/auth/session";
import { scopeFilter } from "@/core/scope";
import {
  ATTACHMENT_ENTITY, SEVERITIES, UNRESOLVED_STATUSES, WORKFLOW_REF_TYPE, isUuid, likePattern, monthRangeVN,
  type LogFilters,
} from "./logic";

const creator = alias(users, "creator");
const assignee = alias(users, "assignee");
const resolver = alias(users, "resolver");

/** Loại trừ các dòng "mốc xử lý" (dòng con) khỏi dòng thời gian. */
const notWorkflowEvent = () => or(isNull(logbookEntries.refType), ne(logbookEntries.refType, WORKFLOW_REF_TYPE));

/** Cột dùng cho danh sách / khối tóm tắt. */
const listColumns = {
  id: logbookEntries.id,
  buildingId: logbookEntries.buildingId,
  buildingCode: buildings.code,
  buildingName: buildings.name,
  roomId: logbookEntries.roomId,
  roomCode: rooms.code,
  category: logbookEntries.category,
  title: logbookEntries.title,
  content: sql<string | null>`left(${logbookEntries.content}, 300)`,
  severity: logbookEntries.severity,
  status: logbookEntries.status,
  cost: logbookEntries.cost,
  occurredAt: logbookEntries.occurredAt,
  isSystem: logbookEntries.isSystem,
  createdByName: creator.name,
  assignedToName: assignee.name,
};

export type LogListItem = {
  id: string;
  buildingId: string;
  buildingCode: string;
  buildingName: string;
  roomId: string | null;
  roomCode: string | null;
  category: LogCategory;
  title: string;
  content: string | null;
  severity: LogSeverity;
  status: LogStatus | null;
  cost: number | null;
  occurredAt: Date;
  isSystem: boolean;
  createdByName: string | null;
  assignedToName: string | null;
  photoCount: number;
};

async function selectList(user: SessionUser, where: (SQL | undefined)[], opts: { limit: number; order?: "recent" | "oldest" }) {
  const db = await getDb();
  const rows = await db
    .select(listColumns)
    .from(logbookEntries)
    .innerJoin(buildings, eq(buildings.id, logbookEntries.buildingId))
    .leftJoin(rooms, eq(rooms.id, logbookEntries.roomId))
    .leftJoin(creator, eq(creator.id, logbookEntries.createdBy))
    .leftJoin(assignee, eq(assignee.id, logbookEntries.assignedTo))
    .where(and(await scopeFilter(user, logbookEntries.buildingId), notWorkflowEvent(), ...where))
    .orderBy(
      ...(opts.order === "oldest"
        ? [asc(logbookEntries.occurredAt), asc(logbookEntries.createdAt)]
        : [desc(logbookEntries.occurredAt), desc(logbookEntries.createdAt)]),
      asc(logbookEntries.id),
    )
    .limit(opts.limit);
  const counts = await photoCounts(user, rows.map((r) => r.id));
  return rows.map((r): LogListItem => ({ ...r, photoCount: counts.get(r.id) ?? 0 }));
}

/** Số ảnh theo từng nhật ký. */
async function photoCounts(user: SessionUser, ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const db = await getDb();
  const rows = await db
    .select({ entityId: attachments.entityId, n: count() })
    .from(attachments)
    .where(and(
      await scopeFilter(user, attachments.buildingId),
      eq(attachments.entityType, ATTACHMENT_ENTITY),
      inArray(attachments.entityId, ids),
    ))
    .groupBy(attachments.entityId);
  return new Map(rows.map((r) => [r.entityId, r.n]));
}

function filterConds(f: Partial<LogFilters>): (SQL | undefined)[] {
  return [
    f.buildingId ? eq(logbookEntries.buildingId, f.buildingId) : undefined,
    f.roomId ? eq(logbookEntries.roomId, f.roomId) : undefined,
    f.category ? eq(logbookEntries.category, f.category) : undefined,
    f.severity ? eq(logbookEntries.severity, f.severity) : undefined,
    f.status === "unresolved"
      ? inArray(logbookEntries.status, [...UNRESOLVED_STATUSES])
      : f.status ? eq(logbookEntries.status, f.status) : undefined,
    f.hideSystem ? eq(logbookEntries.isSystem, false) : undefined,
    f.q ? or(ilike(logbookEntries.title, likePattern(f.q)), ilike(logbookEntries.content, likePattern(f.q))) : undefined,
  ];
}

/** Dòng thời gian nhật ký theo bộ lọc (trong phạm vi user). */
export async function listLogEntries(user: SessionUser, f: LogFilters, limit: number) {
  const rows = await selectList(user, filterConds(f), { limit: limit + 1 });
  return { items: rows.slice(0, limit), hasMore: rows.length > limit };
}

export type SeverityCounts = Record<LogSeverity, { open: number; in_progress: number }>;

/** Đếm việc chưa xong (chưa xử lý + đang xử lý) theo mức độ. */
export async function countUnresolved(user: SessionUser, f: { buildingId?: string; roomId?: string } = {}): Promise<SeverityCounts> {
  const db = await getDb();
  const rows = await db
    .select({ severity: logbookEntries.severity, status: logbookEntries.status, n: count() })
    .from(logbookEntries)
    .where(and(
      await scopeFilter(user, logbookEntries.buildingId),
      inArray(logbookEntries.status, [...UNRESOLVED_STATUSES]),
      f.buildingId ? eq(logbookEntries.buildingId, f.buildingId) : undefined,
      f.roomId ? eq(logbookEntries.roomId, f.roomId) : undefined,
    ))
    .groupBy(logbookEntries.severity, logbookEntries.status);
  const out = Object.fromEntries(SEVERITIES.map((s) => [s, { open: 0, in_progress: 0 }])) as SeverityCounts;
  for (const r of rows) {
    if (out[r.severity] && (r.status === "open" || r.status === "in_progress")) out[r.severity][r.status] += r.n;
  }
  return out;
}

/** Việc chưa xong (cũ nhất trước). */
export async function listUnresolved(user: SessionUser, f: { buildingId?: string; roomId?: string }, limit: number) {
  return selectList(user, [
    inArray(logbookEntries.status, [...UNRESOLVED_STATUSES]),
    f.buildingId ? eq(logbookEntries.buildingId, f.buildingId) : undefined,
    f.roomId ? eq(logbookEntries.roomId, f.roomId) : undefined,
  ], { limit, order: "oldest" });
}

/** Mục gần nhất của tòa/phòng. */
export async function listRecent(user: SessionUser, f: { buildingId?: string; roomId?: string }, limit: number) {
  return selectList(user, filterConds(f), { limit });
}

/** Tổng chi phí sửa chữa (nhật ký ghi tay) phát sinh trong tháng hiện tại, theo phạm vi. */
export async function costThisMonth(user: SessionUser, now: Date = new Date()) {
  const { period, start, end } = monthRangeVN(now);
  const db = await getDb();
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${logbookEntries.cost}), 0)`.mapWith(Number), n: count(logbookEntries.cost) })
    .from(logbookEntries)
    .where(and(
      await scopeFilter(user, logbookEntries.buildingId),
      eq(logbookEntries.isSystem, false),
      gte(logbookEntries.occurredAt, start),
      lt(logbookEntries.occurredAt, end),
    ));
  return { period, total: row?.total ?? 0, entries: row?.n ?? 0 };
}

// ===================== Chi tiết =====================

/** Chi tiết 1 nhật ký — null nếu không tồn tại hoặc ngoài phạm vi. */
export async function getLogEntry(user: SessionUser, id: string) {
  if (!isUuid(id)) return null;
  const db = await getDb();
  const [row] = await db
    .select({
      entry: logbookEntries,
      buildingName: buildings.name,
      buildingCode: buildings.code,
      roomCode: rooms.code,
      createdByName: creator.name,
      assignedToName: assignee.name,
      assignedToPhone: assignee.phone,
      assignedToRole: assignee.role,
      resolvedByName: resolver.name,
    })
    .from(logbookEntries)
    .innerJoin(buildings, eq(buildings.id, logbookEntries.buildingId))
    .leftJoin(rooms, eq(rooms.id, logbookEntries.roomId))
    .leftJoin(creator, eq(creator.id, logbookEntries.createdBy))
    .leftJoin(assignee, eq(assignee.id, logbookEntries.assignedTo))
    .leftJoin(resolver, eq(resolver.id, logbookEntries.resolvedBy))
    .where(and(eq(logbookEntries.id, id), await scopeFilter(user, logbookEntries.buildingId)))
    .limit(1);
  return row ?? null;
}
export type LogEntryDetail = NonNullable<Awaited<ReturnType<typeof getLogEntry>>>;

/** Ảnh của 1 nhật ký (trong phạm vi). */
export async function listEntryPhotos(user: SessionUser, entryId: string) {
  const db = await getDb();
  return db
    .select({
      id: attachments.id,
      fileName: attachments.fileName,
      mimeType: attachments.mimeType,
      createdAt: attachments.createdAt,
      uploadedByName: users.name,
    })
    .from(attachments)
    .leftJoin(users, eq(users.id, attachments.uploadedBy))
    .where(and(
      await scopeFilter(user, attachments.buildingId),
      eq(attachments.entityType, ATTACHMENT_ENTITY),
      eq(attachments.entityId, entryId),
    ))
    .orderBy(asc(attachments.createdAt), asc(attachments.id));
}

/** Các mốc xử lý (bắt đầu, hoàn tất, mở lại, thêm ảnh) của 1 nhật ký. */
export async function listWorkflowEvents(user: SessionUser, entryId: string) {
  const db = await getDb();
  return db
    .select({
      id: logbookEntries.id,
      title: logbookEntries.title,
      content: logbookEntries.content,
      occurredAt: logbookEntries.occurredAt,
      byName: creator.name,
    })
    .from(logbookEntries)
    .leftJoin(creator, eq(creator.id, logbookEntries.createdBy))
    .where(and(
      await scopeFilter(user, logbookEntries.buildingId),
      eq(logbookEntries.refType, WORKFLOW_REF_TYPE),
      eq(logbookEntries.refId, entryId),
    ))
    .orderBy(asc(logbookEntries.occurredAt), asc(logbookEntries.createdAt));
}

// ===================== Danh mục cho form & bộ lọc =====================

/** Tòa đang hoạt động trong phạm vi user. */
export async function listScopedBuildings(user: SessionUser) {
  const db = await getDb();
  return db
    .select({ id: buildings.id, code: buildings.code, name: buildings.name, investorId: buildings.investorId })
    .from(buildings)
    .where(and(await scopeFilter(user, buildings.id), isNull(buildings.archivedAt)))
    .orderBy(asc(buildings.code));
}

/** Phòng đang hoạt động của các tòa (trong phạm vi), nhóm theo tòa. */
export async function listRoomsByBuilding(user: SessionUser, buildingIds: string[]) {
  const out: Record<string, { id: string; code: string }[]> = {};
  if (buildingIds.length === 0) return out;
  const db = await getDb();
  const rows = await db
    .select({ id: rooms.id, code: rooms.code, buildingId: rooms.buildingId })
    .from(rooms)
    .where(and(await scopeFilter(user, rooms.buildingId), inArray(rooms.buildingId, buildingIds), isNull(rooms.archivedAt)))
    .orderBy(asc(rooms.floor), asc(rooms.code));
  for (const r of rows) (out[r.buildingId] ??= []).push({ id: r.id, code: r.code });
  return out;
}

export type Assignee = { id: string; name: string; role: "technician" | "manager" };
const ASSIGNEE_ROLES = ["technician", "manager"] as const;

/** Người phụ trách hợp lệ cho từng tòa: user đang hoạt động, vai trò kỹ thuật/quản lý, có phạm vi chứa tòa. */
export async function listAssigneesByBuilding(blds: { id: string; investorId: string }[]) {
  const out: Record<string, Assignee[]> = {};
  if (blds.length === 0) return out;
  const db = await getDb();
  const rows = await db
    .select({ id: users.id, name: users.name, role: users.role, investorId: userScopes.investorId, buildingId: userScopes.buildingId })
    .from(users)
    .innerJoin(userScopes, eq(userScopes.userId, users.id))
    .where(and(eq(users.active, true), inArray(users.role, [...ASSIGNEE_ROLES])))
    .orderBy(asc(users.name));
  for (const b of blds) {
    const seen = new Set<string>();
    const list: Assignee[] = [];
    for (const r of rows) {
      if (seen.has(r.id) || !(r.buildingId === b.id || r.investorId === b.investorId)) continue;
      seen.add(r.id);
      list.push({ id: r.id, name: r.name, role: r.role as Assignee["role"] });
    }
    out[b.id] = list;
  }
  return out;
}

/** Phòng (kèm tòa) trong phạm vi — dùng cho chip lọc theo phòng. */
export async function getRoomBrief(user: SessionUser, roomId: string) {
  if (!isUuid(roomId)) return null;
  const db = await getDb();
  const [row] = await db
    .select({ id: rooms.id, code: rooms.code, buildingId: rooms.buildingId, buildingName: buildings.name, buildingCode: buildings.code })
    .from(rooms)
    .innerJoin(buildings, eq(buildings.id, rooms.buildingId))
    .where(and(eq(rooms.id, roomId), await scopeFilter(user, rooms.buildingId)))
    .limit(1);
  return row ?? null;
}
