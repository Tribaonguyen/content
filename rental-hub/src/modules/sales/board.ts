/**
 * BẢNG HÀNG — truy vấn & nghiệp vụ có CSDL (server-only).
 *  - listBoard: thẻ tòa (trong PHẠM VI, allowDistribution) + thẻ nguồn ngoài, qua core/inventory.
 *  - getBuildingBoard: sơ đồ phòng theo tầng của 1 tòa (kiểm tra phạm vi → null = notFound).
 *  - getExternalBoard: nhóm tin nguồn ngoài theo đối tác + địa chỉ.
 *  - updateSalesPolicy: sửa buildings.salesPolicy (quyền building.manage + phạm vi tòa) + audit.
 */
import "server-only";
import { and, asc, eq, gt, gte, inArray, isNull, or } from "drizzle-orm";
import { getDb } from "@/db";
import { buildings, rooms, users, type SalesPolicy } from "@/db/schema/core";
import { roomHolds } from "@/db/schema/sales";
import { assertCan, can, type SessionUser } from "@/core/auth/session";
import { assertBuildingAccess, canAccessBuilding, scopeFilter } from "@/core/scope";
import { NotFoundError } from "@/core/errors";
import { writeAudit } from "@/core/audit";
import { todayISO } from "@/core/format";
import { searchInventory, type InventoryItem } from "@/core/inventory";
import { matchesInventoryFilter, normalizeDistrict, type InventoryFilter } from "@/core/inventory-logic";
import { coverPhotos, listPhotos, type Photo } from "@/modules/media/public-api";
import {
  areaLabel, buildBoardCards, cellState, commissionChip, externalGroupKey, isUuid, priceBand, roomTypeGroup, statusEvent,
  type BoardCard, type BoardEvent, type FloorCell,
} from "./logic";

const dayStart = (iso: string) => new Date(`${iso}T00:00:00+07:00`);

/* ============================== Danh sách bảng hàng ============================== */

export type BoardFilter = { q?: string; district?: string; price?: string; type?: string };

export type BoardList = {
  cards: (BoardCard & { cover: string | null })[];
  districts: string[];
  total: number;
};

/** Thẻ bảng hàng theo bộ lọc tối giản. Quyền xem: sales.view (trang tự kiểm tra). */
export async function listBoard(user: SessionUser, f: BoardFilter = {}, now = new Date()): Promise<BoardList> {
  const today = todayISO(now);
  const all = await searchInventory(user, {}); // đã lọc phạm vi + allowDistribution + vacant/notice + hold
  const band = priceBand(f.price);
  const tg = roomTypeGroup(f.type);
  const filter: InventoryFilter = {
    q: f.q?.trim() || undefined,
    districts: f.district ? [f.district] : undefined,
    priceMin: band?.min,
    priceMax: band?.max,
    roomTypes: tg ? [...tg.types] : undefined,
  };
  const items = all.filter((it) => matchesInventoryFilter(it, filter, today));

  const buildingIds = [...new Set(items.flatMap((i) => (i.kind === "room" && i.buildingId ? [i.buildingId] : [])))];
  const policies = new Map<string, { policy: SalesPolicy | null; pct: number | null }>();
  if (buildingIds.length) {
    const db = await getDb();
    const rows = await db.select({ id: buildings.id, policy: buildings.salesPolicy, pct: buildings.salesCommissionPct })
      .from(buildings).where(and(inArray(buildings.id, buildingIds), await scopeFilter(user, buildings.id)));
    for (const r of rows) policies.set(r.id, { policy: r.policy, pct: r.pct });
  }
  const cards = buildBoardCards(items, {
    today,
    commissionOf: (id) => { const p = policies.get(id); return p ? commissionChip(p.policy, p.pct) : null; },
  });
  const covers = buildingIds.length ? await coverPhotos("building", buildingIds) : new Map<string, string>();

  // Chip quận: lấy từ toàn bộ kho (trước khi lọc quận) để luôn chọn lại được
  const dmap = new Map<string, string>();
  for (const it of all) if (it.districtOld) dmap.set(normalizeDistrict(it.districtOld), it.districtOld);
  const districts = [...dmap.values()].sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));

  return {
    cards: cards.map((c) => ({ ...c, cover: c.buildingId ? covers.get(c.buildingId) ?? null : null })),
    districts,
    total: items.filter((i) => !i.hold).length,
  };
}

/* ============================== Bảng hàng 1 tòa ============================== */

export type BuildingBoard = {
  building: {
    id: string; name: string; area: string; address: string; managerName: string | null; managerPhone: string | null;
    propertyType: string; photoFolderUrl: string | null; salesNote: string | null;
  };
  policy: SalesPolicy | null;
  legacyPct: number | null;
  commission: string | null;
  cells: FloorCell[];
  photos: Photo[];
  roomPhotos: Record<string, Photo[]>;
  events: BoardEvent[];
};

/**
 * Bảng hàng của 1 tòa. null khi: id lạ, tòa ngoài PHẠM VI, đã lưu trữ hoặc không cho sale phân phối (trang → notFound()).
 */
export async function getBuildingBoard(user: SessionUser, buildingId: string, now = new Date()): Promise<BuildingBoard | null> {
  if (!isUuid(buildingId)) return null;
  if (!(await canAccessBuilding(user, buildingId))) return null;
  const db = await getDb();
  const [b] = await db.select().from(buildings)
    .where(and(eq(buildings.id, buildingId), await scopeFilter(user, buildings.id))).limit(1);
  if (!b || b.archivedAt || !b.allowDistribution) return null;
  const today = todayISO(now);

  const roomRows = await db.select().from(rooms)
    .where(and(eq(rooms.buildingId, b.id), isNull(rooms.archivedAt), await scopeFilter(user, rooms.buildingId)))
    .orderBy(asc(rooms.floor), asc(rooms.code));
  const roomIds = roomRows.map((r) => r.id);
  const codeOf = new Map(roomRows.map((r) => [r.id, r.code]));

  const holds = roomIds.length
    ? await db.select({ hold: roomHolds, salesName: users.name }).from(roomHolds)
        .innerJoin(users, eq(users.id, roomHolds.salesId))
        .where(and(inArray(roomHolds.roomId, roomIds), or(
          and(isNull(roomHolds.releasedAt), gt(roomHolds.expiresAt, now)),
          gte(roomHolds.createdAt, dayStart(today)),
          gte(roomHolds.releasedAt, dayStart(today)),
        )))
    : [];
  const activeHold = new Map<string, (typeof holds)[number]>();
  for (const h of holds) {
    if (h.hold.roomId && !h.hold.releasedAt && h.hold.expiresAt > now) activeHold.set(h.hold.roomId, h);
  }

  const cells: FloorCell[] = roomRows.map((r) => {
    const h = activeHold.get(r.id);
    return {
      id: r.id, code: r.code, floor: r.floor, roomType: r.roomType, price: r.listPrice, areaM2: r.areaM2 ?? null,
      depositAmount: r.depositAmount, availableFrom: r.status === "notice" ? r.availableFrom : null, features: r.features ?? {},
      state: cellState(r, !!h, today),
      hold: h ? { id: h.hold.id, salesId: h.hold.salesId, salesName: h.salesName, expiresAt: h.hold.expiresAt.toISOString() } : null,
    };
  });

  // Sự kiện hôm nay cho "Thông báo cập nhật": lock/mở lock + phòng đổi trạng thái hôm nay
  const events: BoardEvent[] = [];
  for (const h of holds) {
    const code = h.hold.roomId ? codeOf.get(h.hold.roomId) : undefined;
    if (!code) continue;
    if (h.hold.createdAt >= dayStart(today)) events.push({ kind: "lock", code, at: h.hold.createdAt });
    if (h.hold.releasedAt && h.hold.releasedAt >= dayStart(today)) events.push({ kind: "unlock", code, at: h.hold.releasedAt });
  }
  for (const r of roomRows) {
    const k = statusEvent(r.status);
    if (k && r.updatedAt >= dayStart(today)) events.push({ kind: k, code: r.code, at: r.updatedAt });
  }

  const sellable = cells.filter((c) => c.state === "vacant" || c.state === "soon" || c.state === "held");
  const [photos, roomPhotoList] = await Promise.all([
    listPhotos("building", b.id),
    Promise.all(sellable.map(async (c) => [c.id, await listPhotos("room", c.id)] as const)),
  ]);

  return {
    building: {
      id: b.id, name: b.name, area: areaLabel(b), address: b.address, managerName: b.managerName, managerPhone: b.managerPhone,
      propertyType: b.propertyType, photoFolderUrl: b.photoFolderUrl, salesNote: b.salesNote,
    },
    policy: b.salesPolicy ?? null,
    legacyPct: b.salesCommissionPct ?? null,
    commission: commissionChip(b.salesPolicy, b.salesCommissionPct),
    cells,
    photos,
    roomPhotos: Object.fromEntries(roomPhotoList),
    events,
  };
}

/* ============================== Nguồn ngoài (nhóm theo đối tác + địa chỉ) ============================== */

export type ExternalBoard = {
  title: string; area: string; address: string | null; partnerName: string | null; contact: string | null;
  commissionText: string | null; policyNote: string | null; serviceFeeNote: string | null; photosUrl: string | null;
  items: InventoryItem[];
};

export async function getExternalBoard(user: SessionUser, partnerId: string, addrKey: string): Promise<ExternalBoard | null> {
  if (!isUuid(partnerId) || !addrKey) return null;
  const items = (await searchInventory(user, { source: "external" }))
    .filter((i) => i.partnerId === partnerId && externalGroupKey(i) === addrKey);
  if (!items.length) return null;
  const first = items[0];
  return {
    title: first.buildingName ?? first.addressApprox, area: areaLabel(first), address: first.addressFull,
    partnerName: first.partnerName, contact: first.contactNote, commissionText: first.commissionText,
    policyNote: first.salesNote, serviceFeeNote: items.find((i) => i.serviceFeeNote)?.serviceFeeNote ?? null,
    photosUrl: items.find((i) => i.photosUrl)?.photosUrl ?? null,
    items: items.sort((a, b) => a.price - b.price),
  };
}

/* ============================== Sửa chính sách ============================== */

/** Tòa để sửa chính sách: building.manage + phạm vi. Không có / ngoài phạm vi → NotFoundError. */
export async function loadPolicyTarget(user: SessionUser, buildingId: string) {
  assertCan(user, "building.manage");
  if (!isUuid(buildingId) || !(await canAccessBuilding(user, buildingId))) throw new NotFoundError("Không tìm thấy tòa.");
  const db = await getDb();
  const [b] = await db.select({
    id: buildings.id, name: buildings.name, policy: buildings.salesPolicy, pct: buildings.salesCommissionPct, note: buildings.salesNote, archivedAt: buildings.archivedAt,
  }).from(buildings).where(eq(buildings.id, buildingId)).limit(1);
  if (!b || b.archivedAt) throw new NotFoundError("Không tìm thấy tòa.");
  return b;
}

/**
 * Lưu chính sách sale của tòa. Quyền: building.manage (quản lý tòa/admin) — sale chỉ được xem.
 * Ghi audit `building.sales_policy` (trước/sau).
 */
export async function updateSalesPolicy(user: SessionUser, buildingId: string, policy: SalesPolicy) {
  assertCan(user, "building.manage");
  await assertBuildingAccess(user, buildingId);
  const before = await loadPolicyTarget(user, buildingId);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(buildings).set({ salesPolicy: policy }).where(eq(buildings.id, buildingId));
    await writeAudit({
      userId: user.id, action: "building.sales_policy", entityType: "building", entityId: buildingId, buildingId,
      data: { before: before.policy ?? null, after: policy },
    }, tx);
  });
}

/** Có hiện nút "Sửa chính sách" không. */
export const canEditPolicy = (user: SessionUser) => can(user, "building.manage");
