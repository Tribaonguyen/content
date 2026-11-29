import "server-only";
import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { buildings, investors, rooms, type RoomStatus } from "@/db/schema/core";
import { contracts, tenants } from "@/db/schema/customers";
import { can, type SessionUser } from "@/core/auth/session";
import { canAccessBuilding, scopeFilter } from "@/core/scope";
import { addStatus, compareRoomCode, emptyCounts, isUuid, matchesSearch, sumCounts, type StatusCounts } from "./logic";

export type Building = typeof buildings.$inferSelect;
export type Room = typeof rooms.$inferSelect;

/* ============================== Tòa nhà ============================== */

export type BuildingListItem = Pick<
  Building,
  "id" | "code" | "name" | "propertyType" | "address" | "wardNew" | "wardOld" | "districtOld" | "city" | "marketZone" | "investorId"
> & { investorName: string; counts: StatusCounts };

/** Đếm phòng (không lưu trữ) theo tòa & trạng thái trong phạm vi user. */
async function roomCountsByBuilding(user: SessionUser, buildingIds?: string[]): Promise<Map<string, StatusCounts>> {
  const db = await getDb();
  const rows = await db
    .select({ buildingId: rooms.buildingId, status: rooms.status, n: count() })
    .from(rooms)
    .where(and(
      await scopeFilter(user, rooms.buildingId),
      isNull(rooms.archivedAt),
      buildingIds ? inArray(rooms.buildingId, buildingIds) : undefined,
    ))
    .groupBy(rooms.buildingId, rooms.status);
  const map = new Map<string, StatusCounts>();
  for (const r of rows) {
    let c = map.get(r.buildingId);
    if (!c) map.set(r.buildingId, (c = emptyCounts()));
    addStatus(c, r.status as RoomStatus, Number(r.n));
  }
  return map;
}

/** Danh sách tòa trong phạm vi (bỏ tòa lưu trữ), kèm thống kê phòng. Tìm kiếm không phân biệt dấu. */
export async function listBuildings(user: SessionUser, f: { investorId?: string; q?: string } = {}): Promise<BuildingListItem[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: buildings.id, code: buildings.code, name: buildings.name, propertyType: buildings.propertyType,
      address: buildings.address, wardNew: buildings.wardNew, wardOld: buildings.wardOld, districtOld: buildings.districtOld,
      city: buildings.city, marketZone: buildings.marketZone, investorId: buildings.investorId, investorName: investors.name,
    })
    .from(buildings)
    .innerJoin(investors, eq(investors.id, buildings.investorId))
    .where(and(
      await scopeFilter(user, buildings.id),
      isNull(buildings.archivedAt),
      f.investorId && isUuid(f.investorId) ? eq(buildings.investorId, f.investorId) : undefined,
    ))
    .orderBy(asc(buildings.code));
  const filtered = rows.filter((b) =>
    matchesSearch([b.code, b.name, b.address, b.wardNew, b.wardOld, b.districtOld, b.marketZone, b.investorName], f.q));
  const counts = await roomCountsByBuilding(user);
  return filtered.map((b) => ({ ...b, counts: counts.get(b.id) ?? emptyCounts() }));
}

/** CĐT để lọc/chọn: admin thấy tất cả CĐT đang hoạt động; người khác chỉ CĐT của các tòa trong phạm vi. */
export async function listInvestorOptions(user: SessionUser): Promise<{ id: string; code: string; name: string }[]> {
  const db = await getDb();
  if (user.role === "admin") {
    return db
      .select({ id: investors.id, code: investors.code, name: investors.name })
      .from(investors)
      .where(isNull(investors.archivedAt))
      .orderBy(asc(investors.name));
  }
  return db
    .selectDistinct({ id: investors.id, code: investors.code, name: investors.name })
    .from(buildings)
    .innerJoin(investors, eq(investors.id, buildings.investorId))
    .where(and(await scopeFilter(user, buildings.id), isNull(buildings.archivedAt)))
    .orderBy(asc(investors.name));
}

/** Chi tiết 1 tòa — null nếu id sai/ngoài phạm vi/đã lưu trữ (page gọi notFound()). */
export async function getBuilding(user: SessionUser, id: string): Promise<(Building & { investorName: string }) | null> {
  if (!isUuid(id) || !(await canAccessBuilding(user, id))) return null;
  const db = await getDb();
  const [row] = await db
    .select({ b: buildings, investorName: investors.name })
    .from(buildings)
    .innerJoin(investors, eq(investors.id, buildings.investorId))
    .where(and(eq(buildings.id, id), isNull(buildings.archivedAt), await scopeFilter(user, buildings.id)))
    .limit(1);
  return row ? { ...row.b, investorName: row.investorName } : null;
}

/* ============================== Phòng ============================== */

export type RoomTile = Pick<Room, "id" | "code" | "floor" | "roomType" | "listPrice" | "status" | "availableFrom"> & {
  tenantName: string | null;
};

/**
 * Phòng của 1 tòa cho sơ đồ. Tên khách đang ở (HĐ active) chỉ có khi user có quyền tenant.view.
 * KHÔNG trả giá sàn (dữ liệu nội bộ) để an toàn khi truyền xuống client.
 */
export async function listBuildingRooms(user: SessionUser, buildingId: string): Promise<RoomTile[]> {
  if (!isUuid(buildingId) || !(await canAccessBuilding(user, buildingId))) return [];
  const db = await getDb();
  const list = await db
    .select({
      id: rooms.id, code: rooms.code, floor: rooms.floor, roomType: rooms.roomType,
      listPrice: rooms.listPrice, status: rooms.status, availableFrom: rooms.availableFrom,
    })
    .from(rooms)
    .where(and(eq(rooms.buildingId, buildingId), isNull(rooms.archivedAt), await scopeFilter(user, rooms.buildingId)));

  const tenantByRoom = new Map<string, string>();
  if (can(user, "tenant.view") && list.length) {
    const active = await db
      .select({ roomId: contracts.roomId, fullName: tenants.fullName })
      .from(contracts)
      .innerJoin(tenants, eq(tenants.id, contracts.primaryTenantId))
      .where(and(
        eq(contracts.buildingId, buildingId),
        eq(contracts.status, "active"),
        await scopeFilter(user, contracts.buildingId),
      ));
    for (const c of active) tenantByRoom.set(c.roomId, c.fullName);
  }
  return list
    .map((r) => ({ ...r, tenantName: tenantByRoom.get(r.id) ?? null }))
    .sort((a, b) => b.floor - a.floor || compareRoomCode(a.code, b.code));
}

/** Tất cả mã phòng của tòa (kể cả phòng lưu trữ — vẫn chiếm mã) để xem trước khi tạo hàng loạt. */
export async function listRoomCodes(user: SessionUser, buildingId: string): Promise<string[]> {
  if (!isUuid(buildingId) || !(await canAccessBuilding(user, buildingId))) return [];
  const db = await getDb();
  const rows = await db
    .select({ code: rooms.code })
    .from(rooms)
    .where(and(eq(rooms.buildingId, buildingId), await scopeFilter(user, rooms.buildingId)));
  return rows.map((r) => r.code);
}

export type RoomDetail = {
  room: Room;
  building: Pick<Building, "id" | "code" | "name" | "address" | "investorId">;
  investorName: string;
  activeContractId: string | null;
};

/** Hồ sơ phòng — null nếu id sai/ngoài phạm vi/đã lưu trữ. Có giá sàn: page tự ẩn nếu thiếu quyền room.manage. */
export async function getRoomDetail(user: SessionUser, roomId: string): Promise<RoomDetail | null> {
  if (!isUuid(roomId)) return null;
  const db = await getDb();
  const [row] = await db
    .select({
      room: rooms,
      building: { id: buildings.id, code: buildings.code, name: buildings.name, address: buildings.address, investorId: buildings.investorId },
      investorName: investors.name,
    })
    .from(rooms)
    .innerJoin(buildings, eq(buildings.id, rooms.buildingId))
    .innerJoin(investors, eq(investors.id, buildings.investorId))
    .where(and(
      eq(rooms.id, roomId),
      isNull(rooms.archivedAt),
      isNull(buildings.archivedAt),
      await scopeFilter(user, rooms.buildingId),
    ))
    .limit(1);
  if (!row || !(await canAccessBuilding(user, row.building.id))) return null;
  return { ...row, activeContractId: await activeContractId(user, roomId) };
}

/** Id hợp đồng đang hiệu lực của phòng (null nếu không có). */
export async function activeContractId(user: SessionUser, roomId: string): Promise<string | null> {
  const db = await getDb();
  const [c] = await db
    .select({ id: contracts.id })
    .from(contracts)
    .where(and(eq(contracts.roomId, roomId), eq(contracts.status, "active"), await scopeFilter(user, contracts.buildingId)))
    .limit(1);
  return c?.id ?? null;
}

/* ============================== Tổng hợp cho dashboard ============================== */

export type OccupancySummary = {
  total: StatusCounts;
  byBuilding: { id: string; code: string; name: string; counts: StatusCounts }[];
};

export async function getOccupancySummary(user: SessionUser): Promise<OccupancySummary> {
  const db = await getDb();
  const list = await db
    .select({ id: buildings.id, code: buildings.code, name: buildings.name })
    .from(buildings)
    .where(and(await scopeFilter(user, buildings.id), isNull(buildings.archivedAt)))
    .orderBy(asc(buildings.code));
  const counts = await roomCountsByBuilding(user);
  const byBuilding = list.map((b) => ({ ...b, counts: counts.get(b.id) ?? emptyCounts() }));
  return { total: sumCounts(byBuilding.map((b) => b.counts)), byBuilding };
}
