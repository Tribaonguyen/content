/**
 * MODULE SALE PHÒNG — truy vấn đọc (server-only). Mọi hàm tự lọc quyền xem lead + phạm vi tòa.
 */
import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import { rooms, users, type Role } from "@/db/schema/core";
import { deals, leadActivities, leads, roomHolds, shareCollections, shareItems, viewings } from "@/db/schema/sales";
import { can, type SessionUser } from "@/core/auth/session";
import { canAccessBuilding, scopeFilter } from "@/core/scope";
import { addDays, periodRange, todayISO } from "@/core/format";
import { getInventoryItemsByRefs, searchInventory, type InventoryItem } from "@/core/inventory";
import { ROLE_PERMISSIONS } from "@/core/permissions";
import { VI_FOLD_FROM, VI_FOLD_TO, escapeLike, foldVi, maskPhonesInText } from "@/modules/customers/logic";
import {
  OPEN_STAGES, PIPELINE_STAGES, canSeeLead, canSeeLeadPhone, countRejectReasons, displayPhone, isUuid, normalizePhone,
  retentionUntil, startOfWeek, type Stage,
} from "./logic";
import { suggestItems, type LeadNeedsInput } from "./matching";
import { dealOnlyMine, viewerOf } from "./service";

const dayStart = (iso: string) => new Date(`${iso}T00:00:00+07:00`);

/** Lọc phạm vi cho cột building_id có thể null (null = nguồn ngoài, không thuộc tòa nào). */
async function scopeOrNull(user: SessionUser, col: AnyPgColumn): Promise<SQL | undefined> {
  const sf = await scopeFilter(user, col);
  return sf ? or(isNull(col), sf) : undefined;
}

/** Điều kiện lead user được thấy. */
function leadVisible(user: SessionUser): SQL | undefined {
  return can(user, "lead.view_all") ? undefined : or(isNull(leads.ownerId), eq(leads.ownerId, user.id));
}

const refOf = (r: { itemType: string; roomId: string | null; listingId: string | null }) =>
  r.itemType === "room" && r.roomId ? { kind: "room" as const, id: r.roomId } : r.listingId ? { kind: "listing" as const, id: r.listingId } : null;
const keyOf = (r: { itemType: string; roomId: string | null; listingId: string | null }) => {
  const ref = refOf(r);
  return ref ? `${ref.kind}:${ref.id}` : "";
};

/** Tên/thông tin mặt hàng cho danh sách (qua core/inventory — các dòng đã lọc phạm vi trước khi gọi). */
async function itemsByKey(rows: { itemType: string; roomId: string | null; listingId: string | null }[]): Promise<Map<string, InventoryItem>> {
  const seen = new Set<string>();
  const refs = rows.flatMap((r) => {
    const ref = refOf(r);
    if (!ref) return [];
    const k = `${ref.kind}:${ref.id}`;
    if (seen.has(k)) return [];
    seen.add(k);
    return [ref];
  });
  if (!refs.length) return new Map();
  const items = await getInventoryItemsByRefs(refs);
  return new Map(items.map((i) => [i.key, i]));
}

const LEAD_MANAGER_ROLES = (Object.keys(ROLE_PERMISSIONS) as Role[]).filter((r) => ROLE_PERMISSIONS[r].includes("lead.manage"));

/** Danh sách sale (người có quyền lead.manage, đang hoạt động) — cho bộ lọc & phân công. */
export async function listSalesPeople() {
  const db = await getDb();
  return db.select({ id: users.id, name: users.name, role: users.role }).from(users)
    .where(and(eq(users.active, true), inArray(users.role, LEAD_MANAGER_ROLES))).orderBy(asc(users.name));
}

/* ============================== Bảng điều khiển ============================== */

/** "all" = cả đội (chỉ lead.view_all); còn lại = id sale. Sale thường luôn là chính mình. */
export function resolveSalesTarget(user: SessionUser, requested?: string): string | "all" {
  if (!can(user, "lead.view_all")) return user.id;
  if (requested === "all") return "all";
  if (requested && isUuid(requested)) return requested;
  return user.id;
}

export async function getSalesDashboard(user: SessionUser, target: string | "all", now = new Date()) {
  const db = await getDb();
  const today = todayISO(now);
  const ownerCond = target === "all" ? undefined : eq(leads.ownerId, target);
  const salesCond = (col: AnyPgColumn) => (target === "all" ? undefined : eq(col, target));
  const visible = leadVisible(user);

  const [counts] = await db.select({
    newWeek: sql<number>`count(*) filter (where ${leads.createdAt} >= ${dayStart(startOfWeek(today))})::int`,
    caring: sql<number>`count(*) filter (where ${leads.stage} in ('new','contacted','viewing','negotiating'))::int`,
  }).from(leads).where(and(isNull(leads.archivedAt), visible, ownerCond, target === "all" ? undefined : isNotNull(leads.ownerId)));
  const [pool] = await db.select({ n: sql<number>`count(*)::int` }).from(leads)
    .where(and(isNull(leads.archivedAt), isNull(leads.ownerId), ne(leads.stage, "lost"), ne(leads.stage, "won")));

  const viewingScope = await scopeOrNull(user, viewings.buildingId);
  const upcoming = await db
    .select({ v: viewings, leadName: leads.fullName, leadOwnerId: leads.ownerId, salesName: users.name })
    .from(viewings).innerJoin(leads, eq(leads.id, viewings.leadId)).innerJoin(users, eq(users.id, viewings.salesId))
    .where(and(viewingScope, salesCond(viewings.salesId), eq(viewings.status, "scheduled"),
      gte(viewings.scheduledAt, dayStart(today)), lt(viewings.scheduledAt, dayStart(addDays(today, 8)))))
    .orderBy(asc(viewings.scheduledAt)).limit(20);

  const holdRows = await activeHoldRows(user, { salesId: target === "all" ? undefined : target, now });

  const month = periodRange(today.slice(0, 7));
  const dealScope = await scopeOrNull(user, deals.buildingId);
  const [dm] = await db.select({
    count: sql<number>`count(*)::int`,
    rent: sql<number>`coalesce(sum(${deals.rentAmount}), 0)::bigint`,
    expected: sql<number>`coalesce(sum(${deals.commissionAmount}), 0)::bigint`,
    received: sql<number>`coalesce(sum(${deals.commissionReceived}), 0)::bigint`,
    share: sql<number>`coalesce(sum(${deals.salesShareAmount}), 0)::bigint`,
  }).from(deals).where(and(dealScope, salesCond(deals.salesId), ne(deals.status, "cancelled"), gte(deals.closedAt, month.start), lte(deals.closedAt, month.end)));
  const [pending] = await db.select({
    amount: sql<number>`coalesce(sum(${deals.commissionAmount} - ${deals.commissionReceived}), 0)::bigint`,
  }).from(deals).where(and(dealScope, salesCond(deals.salesId), ne(deals.status, "cancelled"), inArray(deals.commissionStatus, ["pending", "partial"])));

  const items = await itemsByKey([...upcoming.map((u) => u.v), ...holdRows.map((h) => h.hold)]);
  const v = viewerOf(user);
  return {
    newThisWeek: counts?.newWeek ?? 0,
    caring: counts?.caring ?? 0,
    pool: pool?.n ?? 0,
    viewings: upcoming.map((u) => ({
      ...u.v, leadName: canSeeLead(v, { ownerId: u.leadOwnerId }) ? u.leadName : "Khách của sale khác",
      salesName: u.salesName, itemTitle: items.get(keyOf(u.v))?.title ?? "Phòng không còn",
    })),
    holds: holdRows.map((h) => ({ ...h, itemTitle: items.get(keyOf(h.hold))?.title ?? "Phòng" })),
    month: {
      deals: dm?.count ?? 0, rent: Number(dm?.rent ?? 0), expected: Number(dm?.expected ?? 0),
      received: Number(dm?.received ?? 0), share: Number(dm?.share ?? 0),
    },
    commissionPending: Number(pending?.amount ?? 0),
  };
}

/** Giữ chỗ đang hiệu lực (phòng nội bộ lọc theo phạm vi tòa). */
async function activeHoldRows(user: SessionUser, f: { salesId?: string; now: Date; roomId?: string; listingId?: string }) {
  const db = await getDb();
  const roomScope = await scopeFilter(user, rooms.buildingId);
  return db
    .select({ hold: roomHolds, salesName: users.name, leadName: leads.fullName, leadOwnerId: leads.ownerId })
    .from(roomHolds)
    .innerJoin(users, eq(users.id, roomHolds.salesId))
    .leftJoin(leads, eq(leads.id, roomHolds.leadId))
    .leftJoin(rooms, eq(rooms.id, roomHolds.roomId))
    .where(and(
      isNull(roomHolds.releasedAt), gt(roomHolds.expiresAt, f.now),
      roomScope ? or(isNull(roomHolds.roomId), roomScope) : undefined,
      f.salesId ? eq(roomHolds.salesId, f.salesId) : undefined,
      f.roomId ? eq(roomHolds.roomId, f.roomId) : undefined,
      f.listingId ? eq(roomHolds.listingId, f.listingId) : undefined,
    ))
    .orderBy(asc(roomHolds.expiresAt));
}

/* ============================== Pipeline ============================== */

export type PipelineLead = {
  id: string; fullName: string; phone: string | null; stage: Stage; budgetMin: number | null; budgetMax: number | null;
  desiredAreas: string[]; roomTypes: string[]; moveInDate: string | null; lastActivityAt: Date; ownerId: string | null; ownerName: string | null;
  retentionUntil: Date | null;
};

export async function getPipeline(user: SessionUser, target: string | "all", now = new Date()) {
  const db = await getDb();
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const rows = await db
    .select({ lead: leads, ownerName: users.name })
    .from(leads).leftJoin(users, eq(users.id, leads.ownerId))
    .where(and(
      isNull(leads.archivedAt), leadVisible(user),
      target === "all" ? undefined : eq(leads.ownerId, target),
      or(inArray(leads.stage, OPEN_STAGES), gte(leads.updatedAt, since)),
    ))
    .orderBy(desc(leads.lastActivityAt)).limit(400);
  const v = viewerOf(user);
  const byStage = Object.fromEntries(PIPELINE_STAGES.map((s) => [s, [] as PipelineLead[]])) as Record<Stage, PipelineLead[]>;
  for (const { lead, ownerName } of rows) {
    const stage = (PIPELINE_STAGES as readonly string[]).includes(lead.stage) ? (lead.stage as Stage) : "new";
    byStage[stage].push({
      id: lead.id, fullName: lead.fullName, phone: displayPhone(lead.phone, canSeeLeadPhone(v, lead)), stage,
      budgetMin: lead.budgetMin, budgetMax: lead.budgetMax, desiredAreas: lead.desiredAreas, roomTypes: lead.roomTypes,
      moveInDate: lead.moveInDate, lastActivityAt: lead.lastActivityAt, ownerId: lead.ownerId, ownerName,
      retentionUntil: lead.ownerId ? retentionUntil(lead.lastActivityAt) : null,
    });
  }
  return byStage;
}

/* ============================== Danh sách khách ============================== */

export type LeadListFilter = { stage?: string; ownerId?: string; source?: string; q?: string; tab?: "all" | "pool" | "mine" };

export async function listLeads(user: SessionUser, f: LeadListFilter) {
  const db = await getDb();
  const conds: (SQL | undefined)[] = [isNull(leads.archivedAt), leadVisible(user)];
  if (f.tab === "pool") conds.push(isNull(leads.ownerId), notInArray(leads.stage, ["won", "lost"]));
  else if (f.tab === "mine") conds.push(eq(leads.ownerId, user.id));
  if (f.stage && (PIPELINE_STAGES as readonly string[]).includes(f.stage)) conds.push(eq(leads.stage, f.stage as Stage));
  if (f.ownerId && can(user, "lead.view_all") && isUuid(f.ownerId)) conds.push(eq(leads.ownerId, f.ownerId));
  if (f.source) conds.push(eq(leads.source, f.source));
  if (f.q) {
    const digits = normalizePhone(f.q);
    const text = `%${escapeLike(foldVi(f.q))}%`;
    const byName = sql`translate(lower(${leads.fullName}), ${VI_FOLD_FROM}, ${VI_FOLD_TO}) like ${text}`;
    conds.push(digits.length >= 4 && /^[\d\s+().-]+$/.test(f.q) ? sql`${leads.phoneNormalized} like ${`%${digits.replace(/^0/, "")}%`}` : byName);
  }
  const rows = await db
    .select({ lead: leads, ownerName: users.name })
    .from(leads).leftJoin(users, eq(users.id, leads.ownerId))
    .where(and(...conds))
    .orderBy(desc(leads.lastActivityAt)).limit(300);
  const v = viewerOf(user);
  return rows.map(({ lead, ownerName }) => ({
    ...lead, phone: displayPhone(lead.phone, canSeeLeadPhone(v, lead)), zalo: canSeeLeadPhone(v, lead) ? lead.zalo : null,
    ownerName, retentionUntil: lead.ownerId ? retentionUntil(lead.lastActivityAt) : null,
  }));
}

export async function countPoolLeads() {
  const db = await getDb();
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(leads)
    .where(and(isNull(leads.archivedAt), isNull(leads.ownerId), notInArray(leads.stage, ["won", "lost"])));
  return r?.n ?? 0;
}

/* ============================== Chi tiết khách ============================== */

export async function getLeadDetail(user: SessionUser, id: string, now = new Date()) {
  if (!isUuid(id)) return null;
  const db = await getDb();
  const [row] = await db.select({ lead: leads, ownerName: users.name, ownerPhone: users.phone })
    .from(leads).leftJoin(users, eq(users.id, leads.ownerId)).where(eq(leads.id, id)).limit(1);
  const v = viewerOf(user);
  if (!row || !canSeeLead(v, row.lead)) return null;
  const phoneVisible = canSeeLeadPhone(v, row.lead);

  const acts = await db.select({ a: leadActivities, userName: users.name }).from(leadActivities)
    .leftJoin(users, eq(users.id, leadActivities.userId)).where(eq(leadActivities.leadId, id))
    .orderBy(desc(leadActivities.createdAt)).limit(200);

  const vScope = await scopeOrNull(user, viewings.buildingId);
  const vs = await db.select({ v: viewings, salesName: users.name }).from(viewings).innerJoin(users, eq(users.id, viewings.salesId))
    .where(and(eq(viewings.leadId, id), vScope)).orderBy(desc(viewings.scheduledAt));

  const roomScope = await scopeFilter(user, rooms.buildingId);
  const hs = await db.select({ hold: roomHolds, salesName: users.name }).from(roomHolds)
    .innerJoin(users, eq(users.id, roomHolds.salesId)).leftJoin(rooms, eq(rooms.id, roomHolds.roomId))
    .where(and(eq(roomHolds.leadId, id), roomScope ? or(isNull(roomHolds.roomId), roomScope) : undefined))
    .orderBy(desc(roomHolds.createdAt)).limit(20);

  const dScope = await scopeOrNull(user, deals.buildingId);
  const ds = await db.select({ d: deals, salesName: users.name }).from(deals).innerJoin(users, eq(users.id, deals.salesId))
    .where(and(eq(deals.leadId, id), dScope)).orderBy(desc(deals.createdAt));

  const cs = await db.select({
    c: shareCollections, creatorName: users.name, creatorPhone: users.phone,
    items: sql<number>`(select count(*)::int from ${shareItems} where ${shareItems.collectionId} = ${shareCollections.id})`,
  }).from(shareCollections).innerJoin(users, eq(users.id, shareCollections.createdBy))
    .where(eq(shareCollections.leadId, id)).orderBy(desc(shareCollections.createdAt));

  const items = await itemsByKey([...vs.map((x) => x.v), ...hs.map((x) => x.hold), ...ds.map((x) => x.d)]);
  const mask = (s: string | null) => (phoneVisible ? s : maskPhonesInText(s));

  return {
    lead: { ...row.lead, phone: displayPhone(row.lead.phone, phoneVisible), zalo: phoneVisible ? row.lead.zalo : null, note: mask(row.lead.note) },
    phoneVisible,
    rawPhone: phoneVisible ? row.lead.phone : null,
    owner: row.lead.ownerId ? { id: row.lead.ownerId, name: row.ownerName ?? "—", phone: row.ownerPhone } : null,
    retentionUntil: row.lead.ownerId ? retentionUntil(row.lead.lastActivityAt) : null,
    activities: acts.map(({ a, userName }) => ({ ...a, content: mask(a.content), userName })),
    viewings: vs.map(({ v: x, salesName }) => ({ ...x, salesName, item: items.get(keyOf(x)) ?? null, feedback: mask(x.feedback) })),
    holds: hs.map(({ hold, salesName }) => ({ ...hold, salesName, active: !hold.releasedAt && hold.expiresAt > now, item: items.get(keyOf(hold)) ?? null })),
    deals: ds.map(({ d, salesName }) => ({ ...d, salesName, item: items.get(keyOf(d)) ?? null })),
    collections: cs.map(({ c, items: n, creatorName, creatorPhone }) => ({ ...c, itemCount: n, expired: c.expiresAt <= now, creatorName, creatorPhone })),
  };
}
export type LeadDetail = NonNullable<Awaited<ReturnType<typeof getLeadDetail>>>;

/** Gợi ý top N phòng cho khách (lọc cứng + chấm điểm; hoa hồng hiển thị riêng, không vào điểm). */
export async function suggestForLead(user: SessionUser, lead: LeadNeedsInput, limit = 10, now = new Date()) {
  const items = await searchInventory(user, {});
  return suggestItems(items, lead, todayISO(now), limit);
}

/** Khách để chọn trong form (đang chăm sóc, user được thấy). */
export async function leadOptions(user: SessionUser) {
  const db = await getDb();
  const rows = await db.select({ id: leads.id, fullName: leads.fullName, phone: leads.phone, ownerId: leads.ownerId, stage: leads.stage })
    .from(leads)
    .where(and(isNull(leads.archivedAt), notInArray(leads.stage, ["won", "lost"]),
      can(user, "lead.view_all") ? undefined : eq(leads.ownerId, user.id)))
    .orderBy(desc(leads.lastActivityAt)).limit(200);
  const v = viewerOf(user);
  return rows.map((r) => ({ id: r.id, label: `${r.fullName}${r.phone ? ` · ${displayPhone(r.phone, canSeeLeadPhone(v, r))}` : ""}` }));
}

/** Bộ sưu tập còn hạn của tôi (để thêm phòng). */
export async function myActiveCollections(user: SessionUser, now = new Date()) {
  const db = await getDb();
  const rows = await db.select({
    id: shareCollections.id, title: shareCollections.title, leadName: leads.fullName, expiresAt: shareCollections.expiresAt,
    items: sql<number>`(select count(*)::int from ${shareItems} where ${shareItems.collectionId} = ${shareCollections.id})`,
  }).from(shareCollections).leftJoin(leads, eq(leads.id, shareCollections.leadId))
    .where(and(eq(shareCollections.createdBy, user.id), gt(shareCollections.expiresAt, now)))
    .orderBy(desc(shareCollections.createdAt)).limit(30);
  return rows;
}

/* ============================== Phản hồi theo mặt hàng ============================== */

/** Lượt xem + lý do từ chối + lịch sử chốt + giữ chỗ hiện tại của 1 mặt hàng (đã kiểm tra phạm vi bởi người gọi). */
export async function getItemFeedback(user: SessionUser, ref: { kind: "room" | "listing"; id: string }, now = new Date()) {
  const db = await getDb();
  const itemCond = ref.kind === "room" ? eq(viewings.roomId, ref.id) : eq(viewings.listingId, ref.id);
  const vs = await db.select({ v: viewings, leadName: leads.fullName, leadOwnerId: leads.ownerId, salesName: users.name })
    .from(viewings).innerJoin(leads, eq(leads.id, viewings.leadId)).innerJoin(users, eq(users.id, viewings.salesId))
    .where(and(itemCond, await scopeOrNull(user, viewings.buildingId))).orderBy(desc(viewings.scheduledAt)).limit(100);
  const dealCond = ref.kind === "room" ? eq(deals.roomId, ref.id) : eq(deals.listingId, ref.id);
  const ds = await db.select({ d: deals, salesName: users.name, leadName: leads.fullName, leadOwnerId: leads.ownerId })
    .from(deals).innerJoin(users, eq(users.id, deals.salesId)).innerJoin(leads, eq(leads.id, deals.leadId))
    .where(and(dealCond, await scopeOrNull(user, deals.buildingId))).orderBy(desc(deals.createdAt)).limit(20);
  const holds = await activeHoldRows(user, { now, roomId: ref.kind === "room" ? ref.id : undefined, listingId: ref.kind === "listing" ? ref.id : undefined });
  const v = viewerOf(user);
  const done = vs.filter((x) => x.v.status === "done");
  const outcomes: Record<string, number> = {};
  for (const x of done) if (x.v.outcome) outcomes[x.v.outcome] = (outcomes[x.v.outcome] ?? 0) + 1;
  const showDeals = can(user, "deal.view");
  return {
    viewings: vs.map((x) => ({ ...x.v, salesName: x.salesName, leadName: canSeeLead(v, { ownerId: x.leadOwnerId }) ? x.leadName : null, leadVisible: canSeeLead(v, { ownerId: x.leadOwnerId }) })),
    total: vs.length,
    done: done.length,
    noShow: vs.filter((x) => x.v.status === "no_show").length,
    outcomes,
    rejectStats: countRejectReasons(done.map((x) => x.v)),
    deals: showDeals ? ds.filter((x) => !dealOnlyMine(user) || x.d.salesId === user.id).map((x) => ({ ...x.d, salesName: x.salesName, leadName: canSeeLead(v, { ownerId: x.leadOwnerId }) ? x.leadName : null })) : [],
    hold: holds[0] ? { ...holds[0].hold, salesName: holds[0].salesName, leadName: canSeeLead(v, { ownerId: holds[0].leadOwnerId }) ? holds[0].leadName : null } : null,
  };
}

/** Khối "Sale & phản hồi khách" trên /rooms/[id]. null nếu phòng ngoài phạm vi. */
export async function getRoomSalesFeedback(user: SessionUser, roomId: string, now = new Date()) {
  if (!isUuid(roomId)) return null;
  const db = await getDb();
  const [r] = await db.select({ buildingId: rooms.buildingId }).from(rooms).where(eq(rooms.id, roomId)).limit(1);
  if (!r || !(await canAccessBuilding(user, r.buildingId))) return null;
  return getItemFeedback(user, { kind: "room", id: roomId }, now);
}

/* ============================== Lịch xem ============================== */

export async function listViewings(user: SessionUser, f: { when: "upcoming" | "past"; all: boolean; now?: Date }) {
  const db = await getDb();
  const now = f.now ?? new Date();
  const today = todayISO(now);
  const viewAll = can(user, "lead.view_all");
  const mineCond = viewAll && f.all ? undefined : or(eq(viewings.salesId, user.id), eq(leads.ownerId, user.id));
  const timeCond = f.when === "upcoming"
    ? and(gte(viewings.scheduledAt, dayStart(today)), eq(viewings.status, "scheduled"))
    : or(lt(viewings.scheduledAt, dayStart(today)), ne(viewings.status, "scheduled"));
  const rows = await db
    .select({ v: viewings, leadName: leads.fullName, leadOwnerId: leads.ownerId, leadStage: leads.stage, salesName: users.name })
    .from(viewings).innerJoin(leads, eq(leads.id, viewings.leadId)).innerJoin(users, eq(users.id, viewings.salesId))
    .where(and(await scopeOrNull(user, viewings.buildingId), mineCond, timeCond))
    .orderBy(f.when === "upcoming" ? asc(viewings.scheduledAt) : desc(viewings.scheduledAt))
    .limit(200);
  const items = await itemsByKey(rows.map((r) => r.v));
  const v = viewerOf(user);
  return rows.map((r) => ({
    ...r.v, leadName: r.leadName, leadOwnerId: r.leadOwnerId, leadStage: r.leadStage, salesName: r.salesName,
    leadVisible: canSeeLead(v, { ownerId: r.leadOwnerId }), item: items.get(keyOf(r.v)) ?? null,
    canEdit: viewAll || r.v.salesId === user.id || r.leadOwnerId === user.id,
  }));
}

/** Số lịch xem quá giờ chưa ghi kết quả (nhắc sale). */
export async function countOverdueViewings(user: SessionUser, now = new Date()) {
  const db = await getDb();
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(viewings).innerJoin(leads, eq(leads.id, viewings.leadId))
    .where(and(await scopeOrNull(user, viewings.buildingId), or(eq(viewings.salesId, user.id), eq(leads.ownerId, user.id)),
      eq(viewings.status, "scheduled"), lt(viewings.scheduledAt, dayStart(todayISO(now)))));
  return r?.n ?? 0;
}

/* ============================== Chốt & hoa hồng ============================== */

export type DealFilter = { month?: string; salesId?: string; status?: string; commissionStatus?: string };

export async function listDeals(user: SessionUser, f: DealFilter) {
  const db = await getDb();
  const conds: (SQL | undefined)[] = [await scopeOrNull(user, deals.buildingId)];
  if (dealOnlyMine(user)) conds.push(eq(deals.salesId, user.id));
  else if (f.salesId && isUuid(f.salesId)) conds.push(eq(deals.salesId, f.salesId));
  if (f.month && /^\d{4}-\d{2}$/.test(f.month)) {
    const r = periodRange(f.month);
    conds.push(gte(deals.closedAt, r.start), lte(deals.closedAt, r.end));
  }
  if (f.status) conds.push(eq(deals.status, f.status));
  if (f.commissionStatus) conds.push(eq(deals.commissionStatus, f.commissionStatus));
  const rows = await db
    .select({ d: deals, salesName: users.name, leadName: leads.fullName, leadOwnerId: leads.ownerId })
    .from(deals).innerJoin(users, eq(users.id, deals.salesId)).innerJoin(leads, eq(leads.id, deals.leadId))
    .where(and(...conds)).orderBy(desc(deals.closedAt), desc(deals.createdAt)).limit(500);
  const items = await itemsByKey(rows.map((r) => r.d));
  const v = viewerOf(user);
  const list = rows.map((r) => ({
    ...r.d, salesName: r.salesName, leadName: r.leadName, leadVisible: can(user, "sales.view") && canSeeLead(v, { ownerId: r.leadOwnerId }),
    item: items.get(keyOf(r.d)) ?? null,
    canEdit: can(user, "deal.manage") && (r.d.salesId === user.id || can(user, "lead.view_all")),
  }));
  const live = list.filter((d) => d.status !== "cancelled");
  return {
    deals: list,
    totals: {
      count: live.length,
      rent: live.reduce((s, d) => s + d.rentAmount, 0),
      expected: live.reduce((s, d) => s + d.commissionAmount, 0),
      received: live.reduce((s, d) => s + d.commissionReceived, 0),
      share: live.reduce((s, d) => s + d.salesShareAmount, 0),
    },
  };
}

/* ============================== Khối tổng quan ============================== */

/** Khối "Sale tháng này": khách theo giai đoạn, lịch xem hôm nay, chốt & hoa hồng tháng. */
export async function getSalesMonthWidget(user: SessionUser, now = new Date()) {
  const db = await getDb();
  const today = todayISO(now);
  const viewAll = can(user, "lead.view_all");
  const stageRows = await db.select({ stage: leads.stage, n: sql<number>`count(*)::int` }).from(leads)
    .where(and(isNull(leads.archivedAt), viewAll ? undefined : eq(leads.ownerId, user.id))).groupBy(leads.stage);
  const stages = Object.fromEntries(PIPELINE_STAGES.map((s) => [s, 0])) as Record<Stage, number>;
  for (const r of stageRows) if (r.stage in stages) stages[r.stage as Stage] = r.n;
  const [vt] = await db.select({ n: sql<number>`count(*)::int` }).from(viewings).innerJoin(leads, eq(leads.id, viewings.leadId))
    .where(and(await scopeOrNull(user, viewings.buildingId), viewAll ? undefined : or(eq(viewings.salesId, user.id), eq(leads.ownerId, user.id)),
      eq(viewings.status, "scheduled"), gte(viewings.scheduledAt, dayStart(today)), lt(viewings.scheduledAt, dayStart(addDays(today, 1)))));
  const month = periodRange(today.slice(0, 7));
  const [dm] = await db.select({
    count: sql<number>`count(*)::int`,
    expected: sql<number>`coalesce(sum(${deals.commissionAmount}), 0)::bigint`,
    received: sql<number>`coalesce(sum(${deals.commissionReceived}), 0)::bigint`,
  }).from(deals).where(and(await scopeOrNull(user, deals.buildingId), dealOnlyMine(user) ? eq(deals.salesId, user.id) : undefined,
    ne(deals.status, "cancelled"), gte(deals.closedAt, month.start), lte(deals.closedAt, month.end)));
  return {
    stages, viewingsToday: vt?.n ?? 0, scopeLabel: viewAll ? "Cả đội" : "Của tôi",
    deals: dm?.count ?? 0, expected: Number(dm?.expected ?? 0), received: Number(dm?.received ?? 0),
  };
}

/** Tên khách (nếu được thấy) — cho banner "đang tìm phòng cho khách X". */
export async function leadBrief(user: SessionUser, id: string | undefined) {
  if (!id || !isUuid(id)) return null;
  const db = await getDb();
  const [l] = await db.select({ id: leads.id, fullName: leads.fullName, ownerId: leads.ownerId }).from(leads).where(eq(leads.id, id)).limit(1);
  if (!l || !canSeeLead(viewerOf(user), l)) return null;
  return { id: l.id, fullName: l.fullName };
}
