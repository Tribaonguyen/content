/**
 * MODULE SALE PHÒNG — nghiệp vụ có CSDL (tách khỏi server action để test tích hợp được).
 * Mọi hàm nhận `user` tự kiểm tra quyền thao tác + phạm vi dữ liệu.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import { getDb, type DB } from "@/db";
import { buildings, rooms, users, auditLogs } from "@/db/schema/core";
import { contracts } from "@/db/schema/customers";
import { externalListings, externalPartners } from "@/db/schema/sources";
import { deals, leadActivities, leads, roomHolds, shareCollections, shareItems, viewings } from "@/db/schema/sales";
import { assertCan, can, type SessionUser } from "@/core/auth/session";
import { assertRoomAccess, canAccessBuilding } from "@/core/scope";
import { BusinessError, ForbiddenError, NotFoundError } from "@/core/errors";
import { writeAudit } from "@/core/audit";
import { setRoomStatus } from "@/core/room-status";
import { formatDate, formatDateTime, formatVND, todayISO, addDays } from "@/core/format";
import { getInventoryItem, getInventoryItemsByRefs, type InventoryItem } from "@/core/inventory";
import { LEAD_STAGE, LOST_REASONS, REJECT_REASONS, VIEWING_OUTCOME, VIEWING_STATUS } from "@/core/labels";
import { roleCan } from "@/core/permissions";
import {
  DEFAULT_SALES_SHARE_PCT, SHARE_BOOKING_LIMIT_PER_HOUR, SHARE_MAX_ITEMS, SHARE_TTL_DAYS, advanceStage, canSeeLead,
  clampHoldHours, computeCommission, computeSalesShare, decideRetention, deriveCommissionStatus, formatTime, isProtected,
  isShareToken, isUuid, itemLockKey, retentionUntil, stageAfterViewing, type Stage, type Viewer,
} from "./logic";
import { toPublicItem, type PublicItem } from "./public-item";
import { toPublicPolicy, type PublicPolicy } from "./board-logic";
import { listPhotos, publicPhotoUrl } from "@/modules/media/public-api";
import type { DealInput, HoldInput, LeadInput, PublicBookingInput, ShareInput, StageInput, ViewingInput, ViewingResultInput } from "./schemas";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Conn = DB | Tx;
export type Ctx = { now?: Date };
type LeadRow = typeof leads.$inferSelect;
type ItemRef = { kind: "room" | "listing"; id: string };

/** Lỗi nghiệp vụ gắn với ô nhập cụ thể. */
export class FieldBusinessError extends BusinessError {
  constructor(message: string, public fieldErrors: Record<string, string>) {
    super(message);
    this.name = "FieldBusinessError";
  }
}

export const viewerOf = (u: SessionUser): Viewer => ({ id: u.id, viewAll: can(u, "lead.view_all") });
const nowOf = (ctx?: Ctx) => ctx?.now ?? new Date();

async function lock(tx: Tx, key: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
}

/* ============================== Lead: tiện ích chung ============================== */

/** Lead theo id mà user được thấy; không thấy/không có → NotFoundError (trang sẽ notFound()). */
export async function loadLeadFor(db: Conn, user: SessionUser, id: string): Promise<LeadRow> {
  if (!isUuid(id)) throw new NotFoundError("Không tìm thấy khách.");
  const [lead] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
  if (!lead || !canSeeLead(viewerOf(user), lead)) throw new NotFoundError("Không tìm thấy khách.");
  return lead;
}

/** Ghi 1 dòng hoạt động + cập nhật lần tương tác cuối (gia hạn luật giữ khách). */
async function addLeadActivity(
  db: Conn,
  input: { leadId: string; userId: string | null; type: string; content: string | null; meta?: Record<string, unknown> },
  now: Date,
) {
  await db.insert(leadActivities).values({
    leadId: input.leadId, type: input.type, content: input.content, meta: input.meta ?? null, userId: input.userId, createdAt: now,
  });
  await db.update(leads).set({ lastActivityAt: now, updatedAt: now }).where(eq(leads.id, input.leadId));
}

/** Sale (không có lead.view_all) thao tác trên khách chưa có người nhận → tự nhận khách. */
async function claimIfPool(db: Conn, user: SessionUser, lead: LeadRow, now: Date): Promise<LeadRow> {
  if (lead.ownerId || can(user, "lead.view_all")) return lead;
  await db.update(leads).set({ ownerId: user.id, ownedSince: now, updatedAt: now }).where(eq(leads.id, lead.id));
  await addLeadActivity(db, { leadId: lead.id, userId: user.id, type: "system", content: `${user.name} nhận khách từ danh sách chưa có người nhận` }, now);
  return { ...lead, ownerId: user.id, ownedSince: now };
}

async function existingByPhone(db: Conn, phone: string, excludeId?: string) {
  return db
    .select({ id: leads.id, ownerId: leads.ownerId, ownerName: users.name, stage: leads.stage, archivedAt: leads.archivedAt, lastActivityAt: leads.lastActivityAt })
    .from(leads)
    .leftJoin(users, eq(users.id, leads.ownerId))
    .where(and(eq(leads.phoneNormalized, phone), excludeId ? ne(leads.id, excludeId) : undefined));
}

function blockedMessage(ownerName: string | null, until: Date) {
  return `Khách đã thuộc ${ownerName ?? "sale khác"} đến ${formatDate(until)}`;
}

/** Trường nhu cầu cập nhật từ form (bỏ trường trống để không xóa dữ liệu cũ khi nhận lại khách). */
function needsPatch(input: LeadInput) {
  const patch: Partial<typeof leads.$inferInsert> = {};
  if (input.zalo) patch.zalo = input.zalo;
  if (input.segment) patch.segment = input.segment;
  if (input.budgetMin != null) patch.budgetMin = input.budgetMin;
  if (input.budgetMax != null) patch.budgetMax = input.budgetMax;
  if (input.desiredAreas.length) patch.desiredAreas = input.desiredAreas;
  if (input.roomTypes.length) patch.roomTypes = input.roomTypes;
  if (input.workplace) patch.workplace = input.workplace;
  if (input.moveInDate) patch.moveInDate = input.moveInDate;
  if (Object.keys(input.needs.mustHave).length || Object.keys(input.needs.niceToHave).length) patch.needs = input.needs;
  return patch;
}

/** Người nhận được giao khách: phải đang hoạt động và có quyền lead.manage. */
async function assertAssignee(db: Conn, ownerId: string) {
  const [u] = await db.select({ id: users.id, role: users.role, active: users.active, name: users.name }).from(users).where(eq(users.id, ownerId)).limit(1);
  if (!u || !u.active || !roleCan(u.role, "lead.manage")) throw new FieldBusinessError("Người nhận không hợp lệ.", { ownerId: "Chọn sale đang hoạt động" });
  return u;
}

/* ============================== Lead: tạo / sửa / giai đoạn ============================== */

export type CreateLeadResult = { id: string; outcome: "created" | "existing" | "claimed" | "reclaimed" };

/**
 * Tạo khách với LUẬT GIỮ KHÁCH theo SĐT chuẩn hóa (xem decideRetention).
 * `assignTo`: chỉ người có lead.view_all — "pool" = để trống chủ, uuid = giao cho sale đó.
 */
export async function createLead(user: SessionUser, input: LeadInput, opts: Ctx & { assignTo?: string | null } = {}): Promise<CreateLeadResult> {
  assertCan(user, "lead.manage");
  const now = nowOf(opts);
  const db = await getDb();
  const viewAll = can(user, "lead.view_all");
  let ownerId: string | null = user.id;
  if (viewAll && opts.assignTo) {
    if (opts.assignTo === "pool") ownerId = null;
    else if (isUuid(opts.assignTo)) ownerId = (await assertAssignee(db, opts.assignTo)).id;
  }

  return db.transaction(async (tx) => {
    await lock(tx, `sales:lead-phone:${input.phone}`);
    const decision = decideRetention(await existingByPhone(tx, input.phone), ownerId ?? user.id, now);
    const note = input.note?.trim() || null;

    if (decision.kind === "blocked") {
      throw new FieldBusinessError(blockedMessage(decision.ownerName, decision.until), { phone: "SĐT đã có sale chăm sóc" });
    }
    if (decision.kind === "mine") {
      await addLeadActivity(tx, { leadId: decision.leadId, userId: user.id, type: "note", content: note ?? "Khách liên hệ lại (nhập trùng SĐT)" }, now);
      return { id: decision.leadId, outcome: "existing" as const };
    }
    if (decision.kind === "claim_pool" || decision.kind === "reclaim") {
      await tx.update(leads).set({ ...needsPatch(input), ownerId, ownedSince: now, updatedAt: now }).where(eq(leads.id, decision.leadId));
      const content = decision.kind === "claim_pool"
        ? `${user.name} nhận khách từ danh sách chưa có người nhận`
        : `${user.name} nhận lại khách (${decision.previousOwnerName ?? "sale cũ"} không tương tác quá 14 ngày)`;
      await addLeadActivity(tx, { leadId: decision.leadId, userId: user.id, type: "system", content, meta: decision.kind === "reclaim" ? { previousOwnerId: decision.previousOwnerId } : undefined }, now);
      if (note) await addLeadActivity(tx, { leadId: decision.leadId, userId: user.id, type: "note", content: note }, now);
      return { id: decision.leadId, outcome: decision.kind === "claim_pool" ? "claimed" as const : "reclaimed" as const };
    }

    const [lead] = await tx.insert(leads).values({
      fullName: input.fullName, phone: input.phone, phoneNormalized: input.phone, zalo: input.zalo ?? null,
      source: input.source ?? null, segment: input.segment ?? null,
      budgetMin: input.budgetMin ?? null, budgetMax: input.budgetMax ?? null,
      desiredAreas: input.desiredAreas, roomTypes: input.roomTypes, workplace: input.workplace ?? null,
      moveInDate: input.moveInDate ?? null, occupants: input.occupants, vehicles: input.vehicles, needs: input.needs,
      stage: "new", ownerId, ownedSince: ownerId ? now : null, lastActivityAt: now, note,
      createdBy: user.id, createdAt: now, updatedAt: now,
    }).returning({ id: leads.id });
    await tx.insert(leadActivities).values({ leadId: lead.id, type: "system", content: ownerId ? "Tạo khách mới" : "Tạo khách mới (chưa giao sale)", userId: user.id, createdAt: now });
    if (note) await tx.insert(leadActivities).values({ leadId: lead.id, type: "note", content: note, userId: user.id, createdAt: now });
    return { id: lead.id, outcome: "created" as const };
  });
}

/** Sửa thông tin & nhu cầu khách. Đổi SĐT trùng khách khác → chặn. */
export async function updateLead(user: SessionUser, id: string, input: LeadInput, ctx: Ctx = {}) {
  assertCan(user, "lead.manage");
  const now = nowOf(ctx);
  const db = await getDb();
  await db.transaction(async (tx) => {
    const lead = await loadLeadFor(tx, user, id);
    if (input.phone !== lead.phoneNormalized) {
      await lock(tx, `sales:lead-phone:${input.phone}`);
      const dup = (await existingByPhone(tx, input.phone, id)).filter((l) => !l.archivedAt && l.stage !== "lost");
      if (dup.length) {
        const d = dup[0];
        const msg = d.ownerId && d.ownerId !== user.id && isProtected(d, now)
          ? blockedMessage(d.ownerName, retentionUntil(d.lastActivityAt))
          : "SĐT này đã thuộc một khách khác trong hệ thống.";
        throw new FieldBusinessError(msg, { phone: "SĐT trùng khách khác" });
      }
    }
    await tx.update(leads).set({
      fullName: input.fullName, phone: input.phone, phoneNormalized: input.phone, zalo: input.zalo ?? null,
      source: input.source ?? null, segment: input.segment ?? null,
      budgetMin: input.budgetMin ?? null, budgetMax: input.budgetMax ?? null,
      desiredAreas: input.desiredAreas, roomTypes: input.roomTypes, workplace: input.workplace ?? null,
      moveInDate: input.moveInDate ?? null, occupants: input.occupants, vehicles: input.vehicles, needs: input.needs,
      note: input.note ?? lead.note, updatedAt: now,
    }).where(eq(leads.id, id));
    await claimIfPool(tx, user, lead, now);
    await addLeadActivity(tx, { leadId: id, userId: user.id, type: "system", content: "Cập nhật thông tin & nhu cầu khách" }, now);
  });
}

/** Đổi giai đoạn. "Đã chốt" chỉ qua Ghi nhận chốt; "Thất bại" bắt buộc lý do. */
export async function changeLeadStage(user: SessionUser, id: string, input: StageInput, ctx: Ctx = {}) {
  assertCan(user, "lead.manage");
  const now = nowOf(ctx);
  const db = await getDb();
  await db.transaction(async (tx) => {
    let lead = await loadLeadFor(tx, user, id);
    if (input.stage === lead.stage) return;
    if (input.stage === "won") throw new BusinessError("Dùng \"Ghi nhận chốt\" để chuyển khách sang Đã chốt (kèm tiền cọc & hoa hồng).");
    if (lead.stage === "won") {
      const [active] = await tx.select({ id: deals.id }).from(deals).where(and(eq(deals.leadId, id), ne(deals.status, "cancelled"))).limit(1);
      if (active) throw new BusinessError("Khách đang có chốt phòng — hủy chốt trước khi đổi giai đoạn.");
    }
    if (lead.stage === "lost" && lead.phoneNormalized) {
      const dup = (await existingByPhone(tx, lead.phoneNormalized, id)).filter((l) => !l.archivedAt && l.stage !== "lost");
      if (dup.length) throw new BusinessError("SĐT này đã có khách khác đang hoạt động — không mở lại được.");
    }
    lead = await claimIfPool(tx, user, lead, now);
    await tx.update(leads).set({ stage: input.stage, lostReason: input.stage === "lost" ? input.lostReason ?? null : null, updatedAt: now }).where(eq(leads.id, id));
    const label = (s: string) => LEAD_STAGE[s]?.label ?? s;
    const reason = input.stage === "lost" && input.lostReason ? ` · Lý do: ${LOST_REASONS[input.lostReason] ?? input.lostReason}` : "";
    await addLeadActivity(tx, {
      leadId: id, userId: user.id, type: "stage",
      content: `${label(lead.stage)} → ${label(input.stage)}${reason}${input.note ? ` · ${input.note}` : ""}`,
      meta: { from: lead.stage, to: input.stage, lostReason: input.lostReason ?? null },
    }, now);
  });
}

/** Ghi chú / gọi điện / nhắn Zalo. */
export async function addActivity(user: SessionUser, id: string, input: { type: "note" | "call" | "zalo"; content: string }, ctx: Ctx = {}) {
  assertCan(user, "lead.manage");
  const now = nowOf(ctx);
  const db = await getDb();
  await db.transaction(async (tx) => {
    const lead = await claimIfPool(tx, user, await loadLeadFor(tx, user, id), now);
    await addLeadActivity(tx, { leadId: id, userId: user.id, type: input.type, content: input.content }, now);
    if (input.type !== "note" && lead.stage === "new") {
      await tx.update(leads).set({ stage: "contacted" }).where(eq(leads.id, id));
    }
  });
}

/** Nhận khách: khách chưa có người nhận, hoặc khách của sale khác đã quá 14 ngày không tương tác. */
export async function claimLead(user: SessionUser, id: string, ctx: Ctx = {}) {
  assertCan(user, "lead.manage");
  const now = nowOf(ctx);
  const db = await getDb();
  await db.transaction(async (tx) => {
    const lead = await loadLeadFor(tx, user, id);
    if (lead.ownerId === user.id) return;
    let prevName: string | null = null;
    if (lead.ownerId) {
      const [o] = await tx.select({ name: users.name }).from(users).where(eq(users.id, lead.ownerId)).limit(1);
      prevName = o?.name ?? null;
      if (isProtected(lead, now)) throw new BusinessError(blockedMessage(prevName, retentionUntil(lead.lastActivityAt)));
    }
    await tx.update(leads).set({ ownerId: user.id, ownedSince: now, updatedAt: now }).where(eq(leads.id, id));
    await addLeadActivity(tx, {
      leadId: id, userId: user.id, type: "system",
      content: lead.ownerId ? `${user.name} nhận lại khách (${prevName ?? "sale cũ"} không tương tác quá 14 ngày)` : `${user.name} nhận khách từ danh sách chưa có người nhận`,
      meta: lead.ownerId ? { previousOwnerId: lead.ownerId } : undefined,
    }, now);
  });
}

/** Phân công lại (lead.view_all). ownerId null = trả về danh sách chưa có người nhận. */
export async function assignLead(user: SessionUser, id: string, ownerId: string | null, ctx: Ctx = {}) {
  assertCan(user, "lead.view_all");
  const now = nowOf(ctx);
  const db = await getDb();
  await db.transaction(async (tx) => {
    const lead = await loadLeadFor(tx, user, id);
    if ((lead.ownerId ?? null) === ownerId) return;
    const target = ownerId ? await assertAssignee(tx, ownerId) : null;
    await tx.update(leads).set({ ownerId, ownedSince: ownerId ? now : null, updatedAt: now }).where(eq(leads.id, id));
    await addLeadActivity(tx, {
      leadId: id, userId: user.id, type: "system",
      content: target ? `${user.name} giao khách cho ${target.name}` : `${user.name} trả khách về danh sách chưa có người nhận`,
      meta: { previousOwnerId: lead.ownerId, ownerId },
    }, now);
  });
}

/* ============================== Mặt hàng: phạm vi & còn bán ============================== */

/**
 * Lấy mặt hàng qua core/inventory có kiểm tra phạm vi.
 * Phòng nội bộ ngoài phạm vi → ForbiddenError (assertRoomAccess); không có → NotFoundError.
 */
export async function resolveItem(user: SessionUser, ref: ItemRef): Promise<InventoryItem> {
  if (!isUuid(ref.id)) throw new NotFoundError("Không tìm thấy phòng.");
  if (ref.kind === "room") await assertRoomAccess(user, ref.id);
  const item = await getInventoryItem(user, ref.kind, ref.id);
  if (!item) throw new NotFoundError("Không tìm thấy phòng.");
  return item;
}

/** Mặt hàng còn trong kho bán (phòng vacant/notice ở tòa cho phân phối; tin available/soon). */
async function assertSellable(db: Conn, ref: ItemRef) {
  if (ref.kind === "room") {
    const [r] = await db
      .select({ status: rooms.status, archivedAt: rooms.archivedAt, allow: buildings.allowDistribution, bArchived: buildings.archivedAt })
      .from(rooms).innerJoin(buildings, eq(buildings.id, rooms.buildingId)).where(eq(rooms.id, ref.id)).limit(1);
    if (!r) throw new NotFoundError("Không tìm thấy phòng.");
    if (r.archivedAt || r.bArchived || !r.allow || (r.status !== "vacant" && r.status !== "notice")) {
      throw new BusinessError("Phòng không còn trong kho bán (đã cọc, đang ở hoặc ngưng phân phối).");
    }
  } else {
    const [l] = await db
      .select({ status: externalListings.status, pArchived: externalPartners.archivedAt })
      .from(externalListings).innerJoin(externalPartners, eq(externalPartners.id, externalListings.partnerId))
      .where(eq(externalListings.id, ref.id)).limit(1);
    if (!l) throw new NotFoundError("Không tìm thấy phòng.");
    if (l.pArchived || (l.status !== "available" && l.status !== "soon")) throw new BusinessError("Tin này không còn trống (đã cho thuê hoặc ngưng bán).");
  }
}

const holdItemCond = (ref: ItemRef) => (ref.kind === "room" ? eq(roomHolds.roomId, ref.id) : eq(roomHolds.listingId, ref.id));
const dealItemCond = (ref: ItemRef) => (ref.kind === "room" ? eq(deals.roomId, ref.id) : eq(deals.listingId, ref.id));

async function activeHoldOf(db: Conn, ref: ItemRef, now: Date) {
  const [h] = await db
    .select({ hold: roomHolds, salesName: users.name })
    .from(roomHolds).innerJoin(users, eq(users.id, roomHolds.salesId))
    .where(and(holdItemCond(ref), isNull(roomHolds.releasedAt), gt(roomHolds.expiresAt, now)))
    .orderBy(desc(roomHolds.createdAt)).limit(1);
  return h ?? null;
}

const itemTitle = (it: InventoryItem) => it.title;

/* ============================== Giữ chỗ ============================== */

/** Giữ chỗ (mặc định 2h, tối đa 24h). Chống trùng: transaction + advisory lock theo mặt hàng rồi kiểm tra hold hiệu lực. */
export async function createHold(user: SessionUser, input: HoldInput, ctx: Ctx = {}): Promise<string> {
  assertCan(user, "lead.manage");
  const now = nowOf(ctx);
  const item = await resolveItem(user, input.item);
  const db = await getDb();
  return db.transaction(async (tx) => {
    let lead = input.leadId ? await loadLeadFor(tx, user, input.leadId) : null;
    await lock(tx, itemLockKey(input.item.kind, input.item.id));
    await assertSellable(tx, input.item);
    const existing = await activeHoldOf(tx, input.item, now);
    if (existing) {
      throw new BusinessError(`Phòng đang được giữ bởi ${existing.salesName} đến ${formatTime(existing.hold.expiresAt)}.`);
    }
    const [pending] = await tx.select({ id: deals.id }).from(deals).where(and(dealItemCond(input.item), eq(deals.status, "deposited"))).limit(1);
    if (pending) throw new BusinessError("Phòng đã có khách đặt cọc.");
    const hours = clampHoldHours(input.hours);
    const expiresAt = new Date(now.getTime() + hours * 3_600_000);
    const [hold] = await tx.insert(roomHolds).values({
      itemType: input.item.kind,
      roomId: input.item.kind === "room" ? input.item.id : null,
      listingId: input.item.kind === "listing" ? input.item.id : null,
      leadId: lead?.id ?? null, salesId: user.id, expiresAt, note: input.note ?? null, createdAt: now,
    }).returning({ id: roomHolds.id });
    if (lead) {
      lead = await claimIfPool(tx, user, lead, now);
      await addLeadActivity(tx, {
        leadId: lead.id, userId: user.id, type: "hold",
        content: `Giữ chỗ ${itemTitle(item)} đến ${formatDateTime(expiresAt)}${input.note ? ` · ${input.note}` : ""}`,
        meta: { holdId: hold.id, itemType: input.item.kind, itemId: input.item.id },
      }, now);
    }
    return hold.id;
  });
}

/** Nhả giữ chỗ: người giữ hoặc lead.view_all. */
export async function releaseHold(user: SessionUser, holdId: string, ctx: Ctx = {}) {
  assertCan(user, "lead.manage");
  const now = nowOf(ctx);
  if (!isUuid(holdId)) throw new NotFoundError("Không tìm thấy giữ chỗ.");
  const db = await getDb();
  const [h] = await db.select().from(roomHolds).where(eq(roomHolds.id, holdId)).limit(1);
  if (!h) throw new NotFoundError("Không tìm thấy giữ chỗ.");
  if (h.roomId) {
    const [r] = await db.select({ buildingId: rooms.buildingId }).from(rooms).where(eq(rooms.id, h.roomId)).limit(1);
    if (!r || !(await canAccessBuilding(user, r.buildingId))) throw new NotFoundError("Không tìm thấy giữ chỗ.");
  }
  if (h.salesId !== user.id && !can(user, "lead.view_all")) throw new ForbiddenError("Chỉ người giữ chỗ hoặc quản lý được nhả.");
  if (h.releasedAt || h.expiresAt.getTime() <= now.getTime()) throw new BusinessError("Giữ chỗ đã hết hiệu lực.");
  await db.transaction(async (tx) => {
    await tx.update(roomHolds).set({ releasedAt: now }).where(eq(roomHolds.id, holdId));
    if (h.leadId) await addLeadActivity(tx, { leadId: h.leadId, userId: user.id, type: "hold", content: "Nhả giữ chỗ", meta: { holdId } }, now);
  });
}

/* ============================== Lịch xem ============================== */

export async function createViewing(user: SessionUser, input: ViewingInput, ctx: Ctx = {}): Promise<string> {
  assertCan(user, "lead.manage");
  const now = nowOf(ctx);
  const item = await resolveItem(user, input.item);
  const db = await getDb();
  return db.transaction(async (tx) => {
    let lead = await loadLeadFor(tx, user, input.leadId);
    if (lead.archivedAt) throw new BusinessError("Khách đã lưu trữ.");
    await assertSellable(tx, input.item);
    lead = await claimIfPool(tx, user, lead, now);
    const [v] = await tx.insert(viewings).values({
      leadId: lead.id, itemType: input.item.kind,
      roomId: input.item.kind === "room" ? input.item.id : null,
      listingId: input.item.kind === "listing" ? input.item.id : null,
      buildingId: item.buildingId,
      scheduledAt: input.scheduledAt, salesId: lead.ownerId ?? user.id, status: "scheduled", createdAt: now,
    }).returning({ id: viewings.id });
    const stage = advanceStage(lead.stage, "viewing");
    if (stage !== lead.stage) await tx.update(leads).set({ stage }).where(eq(leads.id, lead.id));
    await addLeadActivity(tx, {
      leadId: lead.id, userId: user.id, type: "viewing",
      content: `Hẹn xem ${itemTitle(item)} lúc ${formatDateTime(input.scheduledAt)}${input.note ? ` · ${input.note}` : ""}`,
      meta: { viewingId: v.id, itemType: input.item.kind, itemId: input.item.id },
    }, now);
    return v.id;
  });
}

/** Lịch xem mà user được thao tác: phạm vi tòa (phòng nội bộ) + người dẫn/chủ lead hoặc lead.view_all. */
async function loadViewingFor(db: Conn, user: SessionUser, id: string) {
  if (!isUuid(id)) throw new NotFoundError("Không tìm thấy lịch xem.");
  const [row] = await db.select({ v: viewings, lead: leads }).from(viewings).innerJoin(leads, eq(leads.id, viewings.leadId)).where(eq(viewings.id, id)).limit(1);
  if (!row) throw new NotFoundError("Không tìm thấy lịch xem.");
  if (row.v.buildingId && !(await canAccessBuilding(user, row.v.buildingId))) throw new NotFoundError("Không tìm thấy lịch xem.");
  const mine = row.v.salesId === user.id || row.lead.ownerId === user.id;
  if (!mine && !can(user, "lead.view_all")) throw new NotFoundError("Không tìm thấy lịch xem.");
  return row;
}

/** Ghi kết quả xem: đã xem / không đến / hủy + phản hồi + lý do từ chối → cập nhật giai đoạn lead + activity. */
export async function recordViewingResult(user: SessionUser, id: string, input: ViewingResultInput, ctx: Ctx = {}) {
  assertCan(user, "lead.manage");
  const now = nowOf(ctx);
  const db = await getDb();
  await loadViewingFor(db, user, id); // kiểm tra phạm vi NGOÀI transaction (PGlite 1 kết nối)
  await db.transaction(async (tx) => {
    const [{ v, lead }] = await tx.select({ v: viewings, lead: leads }).from(viewings).innerJoin(leads, eq(leads.id, viewings.leadId)).where(eq(viewings.id, id)).limit(1);
    await tx.update(viewings).set({
      status: input.status, outcome: input.outcome, rejectReasons: input.rejectReasons, feedback: input.feedback ?? null,
    }).where(eq(viewings.id, v.id));
    const stage = stageAfterViewing(lead.stage, input.status, input.outcome);
    if (stage !== lead.stage) await tx.update(leads).set({ stage }).where(eq(leads.id, lead.id));
    const parts = [VIEWING_STATUS[input.status]?.label ?? input.status];
    if (input.outcome) parts.push(VIEWING_OUTCOME[input.outcome]?.label ?? input.outcome);
    if (input.rejectReasons.length) parts.push(`Lý do: ${input.rejectReasons.map((r) => REJECT_REASONS[r] ?? r).join(", ")}`);
    if (input.feedback) parts.push(input.feedback);
    await addLeadActivity(tx, {
      leadId: lead.id, userId: user.id, type: "viewing", content: `Kết quả xem (${formatDateTime(v.scheduledAt)}): ${parts.join(" · ")}`,
      meta: { viewingId: v.id, status: input.status, outcome: input.outcome },
    }, now);
  });
}

/* ============================== Bộ sưu tập gửi khách ============================== */

export function newShareToken(): string {
  return randomBytes(24).toString("base64url"); // 24 byte → 32 ký tự
}

/** Tạo bộ sưu tập (≤ 10 mặt hàng, hết hạn 14 ngày). Trả token để dựng link /s/<token>. */
export async function createShareCollection(user: SessionUser, input: ShareInput, ctx: Ctx = {}): Promise<{ id: string; token: string; expiresAt: Date }> {
  assertCan(user, "lead.manage");
  const now = nowOf(ctx);
  const seen = new Set<string>();
  const refs = input.items.filter((r) => { const k = `${r.kind}:${r.id}`; if (seen.has(k)) return false; seen.add(k); return true; });
  if (!refs.length) throw new FieldBusinessError("Chọn ít nhất 1 phòng.", { items: "Chọn ít nhất 1 phòng" });
  if (refs.length > SHARE_MAX_ITEMS) throw new FieldBusinessError(`Tối đa ${SHARE_MAX_ITEMS} phòng mỗi lần gửi.`, { items: `Tối đa ${SHARE_MAX_ITEMS} phòng` });
  for (const r of refs) await resolveItem(user, r);
  const db = await getDb();
  const token = newShareToken();
  const expiresAt = new Date(now.getTime() + SHARE_TTL_DAYS * 86_400_000);
  return db.transaction(async (tx) => {
    let lead = input.leadId ? await loadLeadFor(tx, user, input.leadId) : null;
    for (const r of refs) await assertSellable(tx, r);
    const [c] = await tx.insert(shareCollections).values({
      token, leadId: lead?.id ?? null, title: input.title, message: input.message ?? null, createdBy: user.id, expiresAt, createdAt: now,
    }).returning({ id: shareCollections.id });
    await tx.insert(shareItems).values(refs.map((r, i) => ({
      collectionId: c.id, itemType: r.kind, roomId: r.kind === "room" ? r.id : null, listingId: r.kind === "listing" ? r.id : null, sortOrder: i,
    })));
    if (lead) {
      lead = await claimIfPool(tx, user, lead, now);
      const stage = advanceStage(lead.stage, "contacted");
      if (stage !== lead.stage) await tx.update(leads).set({ stage }).where(eq(leads.id, lead.id));
      await addLeadActivity(tx, {
        leadId: lead.id, userId: user.id, type: "share", content: `Gửi ${refs.length} phòng: "${input.title}"`,
        meta: { shareCollectionId: c.id, items: refs.length },
      }, now);
    }
    return { id: c.id, token, expiresAt };
  });
}

/** Thêm 1 mặt hàng vào bộ sưu tập còn hạn của mình (hoặc lead.view_all). */
export async function addItemToCollection(user: SessionUser, collectionId: string, ref: ItemRef, ctx: Ctx = {}) {
  assertCan(user, "lead.manage");
  const now = nowOf(ctx);
  if (!isUuid(collectionId)) throw new NotFoundError("Không tìm thấy bộ sưu tập.");
  await resolveItem(user, ref);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await lock(tx, `sales:share:${collectionId}`);
    const [c] = await tx.select().from(shareCollections).where(eq(shareCollections.id, collectionId)).limit(1);
    if (!c || (c.createdBy !== user.id && !can(user, "lead.view_all"))) throw new NotFoundError("Không tìm thấy bộ sưu tập.");
    if (c.expiresAt.getTime() <= now.getTime()) throw new BusinessError("Bộ sưu tập đã hết hạn — tạo bộ mới.");
    await assertSellable(tx, ref);
    const items = await tx.select().from(shareItems).where(eq(shareItems.collectionId, c.id));
    if (items.some((i) => (ref.kind === "room" ? i.roomId === ref.id : i.listingId === ref.id))) throw new BusinessError("Phòng đã có trong bộ sưu tập này.");
    if (items.length >= SHARE_MAX_ITEMS) throw new BusinessError(`Bộ sưu tập đã đủ ${SHARE_MAX_ITEMS} phòng.`);
    await tx.insert(shareItems).values({
      collectionId: c.id, itemType: ref.kind, roomId: ref.kind === "room" ? ref.id : null, listingId: ref.kind === "listing" ? ref.id : null,
      sortOrder: items.length,
    });
    if (c.leadId) await addLeadActivity(tx, { leadId: c.leadId, userId: user.id, type: "share", content: `Thêm 1 phòng vào "${c.title}"`, meta: { shareCollectionId: c.id } }, now);
  });
}

/* ============================== Trang công khai /s/[token] ============================== */

export type PublicCollection =
  | { status: "not_found" }
  | { status: "expired"; salesName: string; salesPhone: string | null }
  | {
      status: "ok";
      title: string;
      message: string | null;
      expiresAt: Date;
      sales: { name: string; phone: string | null };
      items: { item: PublicItem; unavailable: boolean; photos: PublicPhoto[]; policy: PublicPolicy | null }[];
    };

/** Ảnh trên trang công khai: url qua route kiểm tra token (/s/<token>/photo/<id>); ảnh ngoài (Drive/Blob) dùng url gốc. */
export type PublicPhoto = { id: string; url: string; caption: string | null };

async function publicPhotosFor(token: string, it: InventoryItem): Promise<PublicPhoto[]> {
  if (it.kind !== "room") return [];
  const [own, bld] = await Promise.all([listPhotos("room", it.id), it.buildingId ? listPhotos("building", it.buildingId) : Promise.resolve([])]);
  return [...own, ...bld].slice(0, 12).map((p) => ({
    id: p.id,
    url: /^https?:\/\//i.test(p.url) ? p.url : publicPhotoUrl(token, p.id),
    caption: p.caption,
  }));
}

async function collectionByToken(db: Conn, token: string) {
  if (!isShareToken(token)) return null;
  const [row] = await db
    .select({ c: shareCollections, salesName: users.name, salesPhone: users.phone })
    .from(shareCollections).innerJoin(users, eq(users.id, shareCollections.createdBy))
    .where(eq(shareCollections.token, token)).limit(1);
  return row ?? null;
}

/**
 * Dữ liệu trang công khai. Xác thực token TRƯỚC, sau đó mới lấy mặt hàng qua getInventoryItemsByRefs
 * và BẮT BUỘC chuyển qua toPublicItem() (danh sách trắng). `countView` → tăng lượt xem.
 */
export async function getPublicCollection(token: string, opts: Ctx & { countView?: boolean } = {}): Promise<PublicCollection> {
  const now = nowOf(opts);
  const db = await getDb();
  const row = await collectionByToken(db, token);
  if (!row) return { status: "not_found" };
  if (row.c.expiresAt.getTime() <= now.getTime()) return { status: "expired", salesName: row.salesName, salesPhone: row.salesPhone };
  if (opts.countView) {
    await db.update(shareCollections).set({ viewCount: sql`${shareCollections.viewCount} + 1`, lastViewedAt: now }).where(eq(shareCollections.id, row.c.id));
  }
  const items = await db.select().from(shareItems).where(eq(shareItems.collectionId, row.c.id)).orderBy(shareItems.sortOrder);
  const refs = items.flatMap((i) => {
    const id = i.itemType === "room" ? i.roomId : i.listingId;
    return id ? [{ kind: i.itemType as "room" | "listing", id, shareItemId: i.id }] : [];
  });
  const inv = await getInventoryItemsByRefs(refs.map(({ kind, id }) => ({ kind, id })));
  const byKey = new Map(inv.map((it) => [it.key, it]));

  // Mặt hàng không còn trống (đã cọc/đã thuê) → vẫn hiện nhưng đánh dấu
  const roomIds = refs.filter((r) => r.kind === "room").map((r) => r.id);
  const listingIds = refs.filter((r) => r.kind === "listing").map((r) => r.id);
  const open = new Set<string>();
  if (roomIds.length) {
    for (const r of await db.select({ id: rooms.id }).from(rooms).where(and(inArray(rooms.id, roomIds), inArray(rooms.status, ["vacant", "notice"]), isNull(rooms.archivedAt)))) open.add(`room:${r.id}`);
  }
  if (listingIds.length) {
    for (const l of await db.select({ id: externalListings.id }).from(externalListings).where(and(inArray(externalListings.id, listingIds), inArray(externalListings.status, ["available", "soon"])))) open.add(`listing:${l.id}`);
  }
  // Chính sách công khai của tòa (danh sách trắng: phí, tiện ích, nội thất, cọc, số người, quy định — KHÔNG hoa hồng/ghi chú)
  const bIds = [...new Set(inv.flatMap((it) => (it.kind === "room" && it.buildingId ? [it.buildingId] : [])))];
  const policyOf = new Map<string, PublicPolicy | null>();
  if (bIds.length) {
    for (const b of await db.select({ id: buildings.id, policy: buildings.salesPolicy }).from(buildings).where(inArray(buildings.id, bIds))) {
      policyOf.set(b.id, toPublicPolicy(b.policy));
    }
  }
  const out: { item: PublicItem; unavailable: boolean; photos: PublicPhoto[]; policy: PublicPolicy | null }[] = [];
  for (const r of refs) {
    const it = byKey.get(`${r.kind}:${r.id}`);
    if (!it) continue;
    out.push({
      item: toPublicItem(it, r.shareItemId), unavailable: !open.has(it.key),
      photos: await publicPhotosFor(token, it),
      policy: it.kind === "room" && it.buildingId ? policyOf.get(it.buildingId) ?? null : null,
    });
  }
  return {
    status: "ok", title: row.c.title, message: row.c.message, expiresAt: row.c.expiresAt,
    sales: { name: row.salesName, phone: row.salesPhone }, items: out,
  };
}

/**
 * Khách đặt lịch xem qua link công khai: tạo viewing (requestedViaShare) gắn lead của bộ sưu tập,
 * hoặc lead theo SĐT (luật giữ khách), hoặc tạo lead mới thuộc người tạo link. Chống spam ≤ 5 yêu cầu/bộ sưu tập/giờ.
 */
export async function requestViewingViaShare(token: string, input: PublicBookingInput, ctx: Ctx = {}): Promise<{ viewingId: string; leadId: string }> {
  const now = nowOf(ctx);
  if (input.website) throw new BusinessError("Yêu cầu không hợp lệ.");
  const db = await getDb();
  const row = await collectionByToken(db, token);
  if (!row) throw new NotFoundError("Link không tồn tại.");
  const c = row.c;
  if (c.expiresAt.getTime() <= now.getTime()) throw new BusinessError("Link đã hết hạn — vui lòng liên hệ sale để nhận danh sách mới.");
  if (input.preferredAt.getTime() < now.getTime() - 3_600_000) throw new FieldBusinessError("Thời gian mong muốn đã qua.", { preferredAt: "Chọn thời gian sắp tới" });
  if (input.preferredAt.getTime() > now.getTime() + 60 * 86_400_000) throw new FieldBusinessError("Chỉ đặt lịch trong 60 ngày tới.", { preferredAt: "Chọn trong 60 ngày tới" });
  const [si] = await db.select().from(shareItems).where(and(eq(shareItems.id, input.ref), eq(shareItems.collectionId, c.id))).limit(1);
  if (!si) throw new NotFoundError("Không tìm thấy phòng trong danh sách.");
  const ref: ItemRef = si.itemType === "room" ? { kind: "room", id: si.roomId! } : { kind: "listing", id: si.listingId! };

  return db.transaction(async (tx) => {
    await lock(tx, `sales:share:${c.id}`);
    const since = new Date(now.getTime() - 3_600_000);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(leadActivities).where(and(
      eq(leadActivities.type, "viewing"), gte(leadActivities.createdAt, since),
      sql`${leadActivities.meta}->>'shareCollectionId' = ${c.id}`, sql`${leadActivities.meta}->>'via' = 'share'`,
    ));
    if (n >= SHARE_BOOKING_LIMIT_PER_HOUR) {
      throw new BusinessError(`Đã nhận nhiều yêu cầu từ link này, vui lòng thử lại sau hoặc gọi trực tiếp ${row.salesName}${row.salesPhone ? ` (${row.salesPhone})` : ""}.`);
    }

    // Xác định khách (lead)
    let leadId: string;
    let ownerId: string | null;
    let stage: string;
    if (c.leadId) {
      const [l] = await tx.select().from(leads).where(eq(leads.id, c.leadId)).limit(1);
      leadId = l.id; ownerId = l.ownerId; stage = l.stage;
    } else {
      await lock(tx, `sales:lead-phone:${input.phone}`);
      const d = decideRetention(await existingByPhone(tx, input.phone), c.createdBy, now);
      if (d.kind === "create") {
        const [l] = await tx.insert(leads).values({
          fullName: input.fullName, phone: input.phone, phoneNormalized: input.phone, stage: "new",
          ownerId: c.createdBy, ownedSince: now, lastActivityAt: now, createdBy: c.createdBy, createdAt: now, updatedAt: now,
          note: `Khách tự để lại thông tin qua link "${c.title}"`,
        }).returning();
        await tx.insert(leadActivities).values({ leadId: l.id, type: "system", content: `Khách mới từ link "${c.title}"`, createdAt: now });
        leadId = l.id; ownerId = l.ownerId; stage = l.stage;
      } else {
        leadId = d.leadId;
        if (d.kind === "claim_pool" || d.kind === "reclaim") {
          await tx.update(leads).set({ ownerId: c.createdBy, ownedSince: now, updatedAt: now }).where(eq(leads.id, leadId));
          await tx.insert(leadActivities).values({ leadId, type: "system", content: `Khách đặt lịch qua link của ${row.salesName} → chuyển cho ${row.salesName}`, createdAt: now });
        }
        const [l] = await tx.select().from(leads).where(eq(leads.id, leadId)).limit(1);
        ownerId = l.ownerId; stage = l.stage;
      }
    }

    const buildingId = ref.kind === "room"
      ? (await tx.select({ b: rooms.buildingId }).from(rooms).where(eq(rooms.id, ref.id)).limit(1))[0]?.b ?? null
      : null;
    const [v] = await tx.insert(viewings).values({
      leadId, itemType: ref.kind, roomId: ref.kind === "room" ? ref.id : null, listingId: ref.kind === "listing" ? ref.id : null,
      buildingId, scheduledAt: input.preferredAt, salesId: ownerId ?? c.createdBy, status: "scheduled", requestedViaShare: true,
      feedback: input.note ?? null, createdAt: now,
    }).returning({ id: viewings.id });
    const next = advanceStage(stage, "viewing");
    if (next !== stage) await tx.update(leads).set({ stage: next }).where(eq(leads.id, leadId));
    await addLeadActivity(tx, {
      leadId, userId: null, type: "viewing",
      content: `Khách tự đặt lịch xem qua link "${c.title}" lúc ${formatDateTime(input.preferredAt)} · ${input.fullName} · ${input.phone}${input.note ? ` · ${input.note}` : ""}`,
      meta: { via: "share", shareCollectionId: c.id, shareItemId: si.id, viewingId: v.id },
    }, now);
    return { viewingId: v.id, leadId };
  });
}

/* ============================== Chốt & hoa hồng ============================== */

/** Deal mà user được thấy: phạm vi tòa (phòng nội bộ) + sale chỉ thấy deal của mình (trừ lead.view_all / người xem không làm sale). */
export function dealOnlyMine(user: SessionUser) {
  return can(user, "lead.manage") && !can(user, "lead.view_all");
}

/** Kiểm tra quyền xem deal (gọi NGOÀI transaction vì có truy vấn phạm vi). */
async function loadDealFor(db: Conn, user: SessionUser, id: string) {
  if (!isUuid(id)) throw new NotFoundError("Không tìm thấy chốt phòng.");
  const [d] = await db.select().from(deals).where(eq(deals.id, id)).limit(1);
  if (!d) throw new NotFoundError("Không tìm thấy chốt phòng.");
  if (d.buildingId && !(await canAccessBuilding(user, d.buildingId))) throw new NotFoundError("Không tìm thấy chốt phòng.");
  if (dealOnlyMine(user) && d.salesId !== user.id) throw new NotFoundError("Không tìm thấy chốt phòng.");
  return d;
}

function assertDealEditor(user: SessionUser, d: { salesId: string }) {
  assertCan(user, "deal.manage");
  if (d.salesId !== user.id && !can(user, "lead.view_all")) throw new ForbiddenError("Chỉ sale chốt hoặc quản lý được sửa.");
}

/**
 * Ghi nhận chốt (deal.manage): trong 1 transaction — tạo deal, lead → won, nhả giữ chỗ của mặt hàng,
 * phòng nội bộ → reserved (setRoomStatus, đã kiểm tra phạm vi), activity, writeAudit.
 */
export async function createDeal(user: SessionUser, input: DealInput, ctx: Ctx = {}): Promise<string> {
  assertCan(user, "deal.manage");
  const now = nowOf(ctx);
  const today = todayISO(now);
  const item = await resolveItem(user, input.item);
  const db = await getDb();
  return db.transaction(async (tx) => {
    let lead = await loadLeadFor(tx, user, input.leadId);
    if (lead.archivedAt) throw new BusinessError("Khách đã lưu trữ.");
    await lock(tx, itemLockKey(input.item.kind, input.item.id));
    await assertSellable(tx, input.item);
    lead = await claimIfPool(tx, user, lead, now);
    const salesId = lead.ownerId ?? user.id;
    const hold = await activeHoldOf(tx, input.item, now);
    if (hold && hold.hold.salesId !== salesId && hold.hold.salesId !== user.id && hold.hold.leadId !== lead.id) {
      throw new BusinessError(`Phòng đang được giữ bởi ${hold.salesName} đến ${formatTime(hold.hold.expiresAt)} — cần nhả giữ chỗ trước.`);
    }
    const [pending] = await tx.select({ id: deals.id }).from(deals).where(and(dealItemCond(input.item), eq(deals.status, "deposited"))).limit(1);
    if (pending) throw new BusinessError("Phòng đã có khách đặt cọc.");

    const rent = input.rentAmount ?? item.price;
    if (rent <= 0) throw new FieldBusinessError("Nhập tiền phòng.", { rentAmount: "Tiền phòng phải > 0" });
    const pct = input.commissionPct ?? item.commissionPct ?? 0;
    const commission = computeCommission(rent, pct);
    const sharePct = input.salesSharePct ?? DEFAULT_SALES_SHARE_PCT;
    const share = computeSalesShare(commission, sharePct);
    const deposit = input.depositAmount ?? item.depositAmount ?? 0;

    let prevRoom: { status: string; availableFrom: string | null } | null = null;
    if (item.kind === "room") {
      const [r] = await tx.select({ status: rooms.status, availableFrom: rooms.availableFrom }).from(rooms).where(eq(rooms.id, item.id)).limit(1);
      prevRoom = r ?? null;
    }

    const [d] = await tx.insert(deals).values({
      leadId: lead.id, itemType: item.kind,
      roomId: item.kind === "room" ? item.id : null, listingId: item.kind === "listing" ? item.id : null,
      buildingId: item.buildingId, partnerId: item.partnerId,
      status: "deposited", rentAmount: rent, depositAmount: deposit, depositReceivedBy: input.depositReceivedBy ?? null,
      termMonths: input.termMonths ?? null, moveInDate: input.moveInDate ?? null,
      commissionPct: pct, commissionAmount: commission, commissionReceived: 0, commissionStatus: "pending", salesShareAmount: share,
      salesId, closedAt: input.closedAt ?? today, note: input.note ?? null, createdBy: user.id, createdAt: now, updatedAt: now,
    }).returning({ id: deals.id });

    await tx.update(leads).set({ stage: "won", lostReason: null, updatedAt: now }).where(eq(leads.id, lead.id));
    await tx.update(roomHolds).set({ releasedAt: now }).where(and(holdItemCond(input.item), isNull(roomHolds.releasedAt), gt(roomHolds.expiresAt, now)));
    if (item.kind === "room") {
      await setRoomStatus({ roomId: item.id, status: "reserved", userId: user.id, reason: `Khách ${lead.fullName} đặt cọc qua sale (${formatVND(deposit)})` }, tx);
    }
    await addLeadActivity(tx, {
      leadId: lead.id, userId: user.id, type: "deal",
      content: `Chốt ${itemTitle(item)} · tiền phòng ${formatVND(rent)} · cọc ${formatVND(deposit)} · hoa hồng ${formatVND(commission)}`,
      meta: { dealId: d.id },
    }, now);
    await writeAudit({
      userId: user.id, action: "deal.create", entityType: "deal", entityId: d.id, buildingId: item.buildingId,
      data: {
        leadId: lead.id, itemType: item.kind, itemId: item.id, rentAmount: rent, depositAmount: deposit, depositReceivedBy: input.depositReceivedBy ?? null,
        commissionPct: pct, commissionAmount: commission, salesSharePct: sharePct, salesShareAmount: share, salesId,
        previousRoomStatus: prevRoom?.status ?? null, previousAvailableFrom: prevRoom?.availableFrom ?? null,
      },
    }, tx);
    return d.id;
  });
}

/** Cập nhật hoa hồng đã nhận — trạng thái tự suy ra (chờ / một phần / đã nhận). */
export async function updateDealCommission(user: SessionUser, id: string, input: { commissionReceived: number; note?: string }, ctx: Ctx = {}) {
  const now = nowOf(ctx);
  const db = await getDb();
  assertDealEditor(user, await loadDealFor(db, user, id));
  await db.transaction(async (tx) => {
    const [d] = await tx.select().from(deals).where(eq(deals.id, id)).limit(1);
    if (d.status === "cancelled") throw new BusinessError("Chốt phòng đã hủy.");
    const received = Math.max(0, Math.round(input.commissionReceived));
    const status = deriveCommissionStatus(d.commissionAmount, received, d.status);
    await tx.update(deals).set({
      commissionReceived: received, commissionStatus: status, updatedAt: now,
      note: input.note ? [d.note, `${formatDate(todayISO(now))}: ${input.note}`].filter(Boolean).join("\n") : d.note,
    }).where(eq(deals.id, id));
    await writeAudit({
      userId: user.id, action: "deal.commission", entityType: "deal", entityId: id, buildingId: d.buildingId,
      data: { from: d.commissionReceived, to: received, status, note: input.note ?? null },
    }, tx);
  });
}

/** Đánh dấu đã ký HĐ (gắn HĐ nội bộ đang hiệu lực của phòng nếu có). */
export async function markDealSigned(user: SessionUser, id: string, ctx: Ctx = {}) {
  const now = nowOf(ctx);
  const db = await getDb();
  assertDealEditor(user, await loadDealFor(db, user, id));
  await db.transaction(async (tx) => {
    const [d] = await tx.select().from(deals).where(eq(deals.id, id)).limit(1);
    if (d.status !== "deposited") throw new BusinessError("Chỉ chốt đang ở trạng thái Đã cọc mới chuyển sang Đã ký HĐ.");
    let contractId: string | null = null;
    if (d.roomId) {
      const [c] = await tx.select({ id: contracts.id }).from(contracts).where(and(eq(contracts.roomId, d.roomId), eq(contracts.status, "active"))).limit(1);
      contractId = c?.id ?? null;
    }
    await tx.update(deals).set({ status: "signed", contractId, updatedAt: now }).where(eq(deals.id, id));
    await addLeadActivity(tx, { leadId: d.leadId, userId: user.id, type: "deal", content: "Khách đã ký hợp đồng", meta: { dealId: id, contractId } }, now);
    await writeAudit({ userId: user.id, action: "deal.sign", entityType: "deal", entityId: id, buildingId: d.buildingId, data: { contractId } }, tx);
  });
}

/** Hủy chốt (lý do): lead → đang chốt; phòng nội bộ → trống nếu chưa có HĐ hiệu lực (hoặc trả lại trạng thái trước khi chốt). */
export async function cancelDeal(user: SessionUser, id: string, reason: string, ctx: Ctx = {}) {
  const now = nowOf(ctx);
  const db = await getDb();
  const pre = await loadDealFor(db, user, id);
  assertDealEditor(user, pre);
  if (pre.roomId) await assertRoomAccess(user, pre.roomId);
  await db.transaction(async (tx) => {
    const [d] = await tx.select().from(deals).where(eq(deals.id, id)).limit(1);
    if (d.status === "cancelled") throw new BusinessError("Chốt phòng đã hủy trước đó.");
    await tx.update(deals).set({
      status: "cancelled", commissionStatus: "cancelled", updatedAt: now,
      note: [d.note, `Hủy ${formatDate(todayISO(now))}: ${reason}`].filter(Boolean).join("\n"),
    }).where(eq(deals.id, id));

    const [other] = await tx.select({ id: deals.id }).from(deals).where(and(eq(deals.leadId, d.leadId), ne(deals.status, "cancelled"), ne(deals.id, id))).limit(1);
    const [lead] = await tx.select().from(leads).where(eq(leads.id, d.leadId)).limit(1);
    if (lead && lead.stage === "won" && !other) await tx.update(leads).set({ stage: "negotiating", updatedAt: now }).where(eq(leads.id, d.leadId));

    let roomAction: string | null = null;
    if (d.roomId) {
      const [room] = await tx.select({ status: rooms.status }).from(rooms).where(eq(rooms.id, d.roomId)).limit(1);
      const [activeContract] = await tx.select({ id: contracts.id, noticeDate: contracts.noticeDate }).from(contracts)
        .where(and(eq(contracts.roomId, d.roomId), eq(contracts.status, "active"))).limit(1);
      if (room?.status === "reserved") {
        if (!activeContract) {
          await setRoomStatus({ roomId: d.roomId, status: "vacant", userId: user.id, reason: `Hủy cọc: ${reason}` }, tx);
          roomAction = "vacant";
        } else if (activeContract.noticeDate) {
          // Phòng đang có khách cũ báo trả: trả về "sắp trống" như trước khi chốt
          const [a] = await tx.select({ data: auditLogs.data }).from(auditLogs)
            .where(and(eq(auditLogs.entityType, "deal"), eq(auditLogs.entityId, id), eq(auditLogs.action, "deal.create"))).limit(1);
          const prev = a?.data as { previousRoomStatus?: string; previousAvailableFrom?: string | null } | null;
          if (prev?.previousRoomStatus === "notice") {
            await setRoomStatus({ roomId: d.roomId, status: "notice", availableFrom: prev.previousAvailableFrom ?? null, userId: user.id, reason: `Hủy cọc: ${reason}` }, tx);
            roomAction = "notice";
          }
        }
      }
    }
    await addLeadActivity(tx, { leadId: d.leadId, userId: user.id, type: "deal", content: `Hủy chốt phòng: ${reason}`, meta: { dealId: id } }, now);
    await writeAudit({
      userId: user.id, action: "deal.cancel", entityType: "deal", entityId: id, buildingId: d.buildingId,
      data: { reason, previousStatus: d.status, commissionReceived: d.commissionReceived, roomAction },
    }, tx);
  });
}

/** Ngày hết hạn mặc định của link (để hiển thị). */
export const shareExpiryFrom = (now: Date) => addDays(todayISO(now), SHARE_TTL_DAYS);

/** Kiểu giai đoạn dùng ở trang. */
export type { Stage };
