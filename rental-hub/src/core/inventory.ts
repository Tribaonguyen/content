import "server-only";
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { buildings, investors, rooms, users } from "@/db/schema/core";
import { externalListings, externalPartners } from "@/db/schema/sources";
import { roomHolds } from "@/db/schema/sales";
import type { SessionUser } from "@/core/auth/session";
import { scopeFilter } from "@/core/scope";
import { todayISO } from "@/core/format";
import { foldVietnamese, type InventoryFilter, type InventoryItem, matchesInventoryFilter } from "@/core/inventory-logic";

export type { InventoryFilter, InventoryItem, InventoryKind } from "@/core/inventory-logic";

/**
 * KHO PHÒNG BÁN HỢP NHẤT — phòng trống/sắp trống nội bộ + tin nguồn ngoài, cùng một khuôn `InventoryItem`.
 *  - Phòng nội bộ: lọc theo PHẠM VI của user (scopeFilter) + tòa cho phép phân phối + phòng vacant/notice.
 *  - Nguồn ngoài: mọi tin available/soon của đối tác chưa lưu trữ.
 *  - Kèm thông tin giữ chỗ đang hiệu lực (room_holds chưa nhả, chưa hết hạn).
 * Quyền xem kho: "sales.view" (người gọi tự kiểm tra trước).
 */
export async function searchInventory(user: SessionUser, filter: InventoryFilter = {}): Promise<InventoryItem[]> {
  const db = await getDb();
  const today = todayISO();
  const wantInternal = filter.source !== "external";
  const wantExternal = filter.source !== "internal";
  const items: InventoryItem[] = [];

  if (wantInternal) {
    const rows = await db
      .select({
        room: rooms,
        building: buildings,
        investorName: investors.name,
      })
      .from(rooms)
      .innerJoin(buildings, eq(buildings.id, rooms.buildingId))
      .innerJoin(investors, eq(investors.id, buildings.investorId))
      .where(and(
        await scopeFilter(user, rooms.buildingId),
        isNull(rooms.archivedAt), isNull(buildings.archivedAt),
        eq(buildings.allowDistribution, true),
        inArray(rooms.status, ["vacant", "notice"]),
      ));
    for (const { room, building, investorName } of rows) items.push(roomToItem(room, building, investorName, today));
  }

  if (wantExternal) {
    const rows = await db
      .select({ listing: externalListings, partner: externalPartners })
      .from(externalListings)
      .innerJoin(externalPartners, eq(externalPartners.id, externalListings.partnerId))
      .where(and(isNull(externalPartners.archivedAt), inArray(externalListings.status, ["available", "soon"])));
    for (const { listing, partner } of rows) items.push(listingToItem(listing, partner, today));
  }

  await attachHolds(items);
  const filtered = items.filter((it) => matchesInventoryFilter(it, filter, today));
  return sortItems(filtered, filter.sort);
}

/** Lấy đúng các mặt hàng theo tham chiếu. KHÔNG lọc phạm vi — chỉ dùng sau khi đã kiểm tra quyền (vd token link chia sẻ hợp lệ). */
export async function getInventoryItemsByRefs(refs: { kind: "room" | "listing"; id: string }[]): Promise<InventoryItem[]> {
  const db = await getDb();
  const today = todayISO();
  const roomIds = refs.filter((r) => r.kind === "room").map((r) => r.id);
  const listingIds = refs.filter((r) => r.kind === "listing").map((r) => r.id);
  const out: InventoryItem[] = [];
  if (roomIds.length) {
    const rows = await db.select({ room: rooms, building: buildings, investorName: investors.name })
      .from(rooms).innerJoin(buildings, eq(buildings.id, rooms.buildingId)).innerJoin(investors, eq(investors.id, buildings.investorId))
      .where(inArray(rooms.id, roomIds));
    for (const r of rows) out.push(roomToItem(r.room, r.building, r.investorName, today));
  }
  if (listingIds.length) {
    const rows = await db.select({ listing: externalListings, partner: externalPartners })
      .from(externalListings).innerJoin(externalPartners, eq(externalPartners.id, externalListings.partnerId))
      .where(inArray(externalListings.id, listingIds));
    for (const r of rows) out.push(listingToItem(r.listing, r.partner, today));
  }
  await attachHolds(out);
  const order = new Map(refs.map((r, i) => [`${r.kind}:${r.id}`, i]));
  return out.sort((a, b) => (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0));
}

/** Một mặt hàng có kiểm tra phạm vi (phòng nội bộ ngoài phạm vi → null). */
export async function getInventoryItem(user: SessionUser, kind: "room" | "listing", id: string): Promise<InventoryItem | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [item] = await getInventoryItemsByRefs([{ kind, id }]);
  if (!item) return null;
  if (item.kind === "room") {
    const { canAccessBuilding } = await import("@/core/scope");
    if (!item.buildingId || !(await canAccessBuilding(user, item.buildingId))) return null;
  }
  return item;
}

// ---------------------------------------------------------------------------

type RoomRow = typeof rooms.$inferSelect;
type BuildingRow = typeof buildings.$inferSelect;
type ListingRow = typeof externalListings.$inferSelect;
type PartnerRow = typeof externalPartners.$inferSelect;

const approx = (...parts: (string | null | undefined)[]) => parts.filter((p) => p && p.trim()).join(", ");

function roomToItem(room: RoomRow, b: BuildingRow, investorName: string, today: string): InventoryItem {
  const availableFrom = room.status === "notice" ? room.availableFrom : null;
  const pct = b.salesCommissionPct ?? null;
  return {
    key: `room:${room.id}`,
    kind: "room",
    id: room.id,
    title: `Phòng ${room.code} · ${b.name}`,
    code: room.code,
    sourceLabel: `Nội bộ · ${investorName}`,
    buildingId: b.id,
    buildingName: b.name,
    partnerId: null,
    partnerName: null,
    propertyType: b.propertyType,
    roomType: room.roomType,
    areaM2: room.areaM2 ?? null,
    price: room.listPrice,
    floorPrice: room.floorPrice ?? null,
    depositAmount: room.depositAmount,
    depositMonths: null,
    districtOld: b.districtOld,
    wardNew: b.wardNew,
    wardOld: b.wardOld,
    marketZone: b.marketZone,
    addressApprox: approx(b.wardNew ?? b.wardOld, b.districtOld),
    addressFull: b.address,
    availableFrom,
    availability: availableFrom && availableFrom > today ? "soon" : "now",
    features: room.features ?? {},
    commissionPct: pct,
    commissionEstimate: pct != null ? Math.round((room.listPrice * pct) / 100) : null,
    commissionText: pct != null ? `${pct}% tháng đầu` : null,
    serviceFeeNote: null,
    photosUrl: null,
    contactNote: b.managerName ? `${b.managerName}${b.managerPhone ? ` · ${b.managerPhone}` : ""}` : null,
    salesNote: b.salesNote,
    note: room.note,
    hold: null,
    updatedAt: room.updatedAt,
  };
}

function listingToItem(l: ListingRow, p: PartnerRow, today: string): InventoryItem {
  const pct = l.commissionPct ?? p.defaultCommissionPct ?? null;
  const availableFrom = l.availableFrom ?? null;
  return {
    key: `listing:${l.id}`,
    kind: "listing",
    id: l.id,
    title: `${l.externalCode ? `${l.externalCode} · ` : ""}${l.buildingName ?? l.address ?? "Nguồn ngoài"}`,
    code: l.externalCode,
    sourceLabel: `Nguồn ngoài · ${p.name}`,
    buildingId: null,
    buildingName: l.buildingName,
    partnerId: p.id,
    partnerName: p.name,
    propertyType: l.propertyType,
    roomType: l.roomType,
    areaM2: l.areaM2 ?? null,
    price: l.price,
    floorPrice: null,
    depositAmount: l.depositMonths != null ? Math.round(l.price * l.depositMonths) : null,
    depositMonths: l.depositMonths ?? null,
    districtOld: l.districtOld,
    wardNew: l.wardNew,
    wardOld: l.wardOld,
    marketZone: l.marketZone,
    addressApprox: approx(l.wardNew ?? l.wardOld, l.districtOld),
    addressFull: l.address,
    availableFrom,
    availability: availableFrom && availableFrom > today ? "soon" : "now",
    features: l.features ?? {},
    commissionPct: pct,
    commissionEstimate: pct != null ? Math.round((l.price * pct) / 100) : null,
    commissionText: l.commissionText ?? p.defaultCommissionText,
    serviceFeeNote: l.serviceFeeNote,
    photosUrl: l.photosUrl,
    contactNote: l.contactNote ?? (p.contactName || p.phone ? approx(p.contactName, p.phone) : null),
    salesNote: p.policyNote,
    note: l.note,
    hold: null,
    updatedAt: l.updatedAt,
  };
}

async function attachHolds(items: InventoryItem[]) {
  if (!items.length) return;
  const db = await getDb();
  const roomIds = items.filter((i) => i.kind === "room").map((i) => i.id);
  const listingIds = items.filter((i) => i.kind === "listing").map((i) => i.id);
  const conds = [];
  if (roomIds.length) conds.push(inArray(roomHolds.roomId, roomIds));
  if (listingIds.length) conds.push(inArray(roomHolds.listingId, listingIds));
  const holds = await db
    .select({ hold: roomHolds, salesName: users.name })
    .from(roomHolds)
    .innerJoin(users, eq(users.id, roomHolds.salesId))
    .where(and(isNull(roomHolds.releasedAt), gt(roomHolds.expiresAt, sql`now()`), or(...conds)));
  const byKey = new Map<string, (typeof holds)[number]>();
  for (const h of holds) byKey.set(h.hold.roomId ? `room:${h.hold.roomId}` : `listing:${h.hold.listingId}`, h);
  for (const it of items) {
    const h = byKey.get(it.key);
    if (h) it.hold = { id: h.hold.id, salesId: h.hold.salesId, salesName: h.salesName, leadId: h.hold.leadId, expiresAt: h.hold.expiresAt };
  }
}

function sortItems(items: InventoryItem[], sort: InventoryFilter["sort"]) {
  const s = [...items];
  if (sort === "price_desc") s.sort((a, b) => b.price - a.price);
  else if (sort === "newest") s.sort((a, b) => +b.updatedAt - +a.updatedAt);
  else if (sort === "available") s.sort((a, b) => (a.availableFrom ?? "") .localeCompare(b.availableFrom ?? "") || a.price - b.price);
  else s.sort((a, b) => a.price - b.price);
  return s;
}

/** Dùng cho ô tìm kiếm không dấu ở nơi khác. */
export { foldVietnamese };
