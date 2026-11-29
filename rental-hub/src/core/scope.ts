import "server-only";
import { cache } from "react";
import { and, eq, inArray, isNull, or, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import { buildings, rooms } from "@/db/schema/core";
import type { SessionUser } from "@/core/auth/session";
import { ForbiddenError, NotFoundError } from "@/core/errors";

/**
 * PHẠM VI DỮ LIỆU — mọi truy vấn dữ liệu nghiệp vụ PHẢI đi qua đây.
 * Trả về danh sách building_id user được thấy, hoặc "all" với admin.
 */
export async function accessibleBuildingIds(user: SessionUser): Promise<string[] | "all"> {
  if (user.role === "admin") return "all";
  return loadAccessibleBuildingIds(user.id, user.scope.investorIds.join(","), user.scope.buildingIds.join(","));
}

/** Cache theo request (1 trang gọi phạm vi nhiều lần chỉ query 1 lần). */
const loadAccessibleBuildingIds = cache(async (_userId: string, investorCsv: string, buildingCsv: string): Promise<string[]> => {
  const investorIds = investorCsv ? investorCsv.split(",") : [];
  const buildingIds = buildingCsv ? buildingCsv.split(",") : [];
  return queryAccessibleBuildingIds(investorIds, buildingIds);
});

async function queryAccessibleBuildingIds(investorIds: string[], buildingIds: string[]): Promise<string[]> {
  if (investorIds.length === 0 && buildingIds.length === 0) return [];
  const db = await getDb();
  const conds: SQL[] = [];
  if (investorIds.length) conds.push(inArray(buildings.investorId, investorIds));
  if (buildingIds.length) conds.push(inArray(buildings.id, buildingIds));
  const rows = await db
    .select({ id: buildings.id })
    .from(buildings)
    .where(and(isNull(buildings.archivedAt), or(...conds)));
  return rows.map((r) => r.id);
}

/** User có quyền với chủ đầu tư này không (admin: luôn có; còn lại: được cấp CĐT, hoặc có ít nhất 1 tòa của CĐT). */
export async function canAccessInvestor(user: SessionUser, investorId: string): Promise<boolean> {
  if (user.role === "admin") return true;
  if (user.scope.investorIds.includes(investorId)) return true;
  const ids = await accessibleBuildingIds(user);
  if (ids === "all") return true;
  if (ids.length === 0) return false;
  const db = await getDb();
  const rows = await db.select({ id: buildings.id }).from(buildings)
    .where(and(eq(buildings.investorId, investorId), inArray(buildings.id, ids))).limit(1);
  return rows.length > 0;
}

/**
 * Điều kiện WHERE lọc theo phạm vi cho cột building_id bất kỳ.
 * Dùng: .where(and(await scopeFilter(user, invoices.buildingId), ...))
 * Trả về undefined với admin (không lọc). Với user không có phạm vi → điều kiện luôn sai.
 */
export async function scopeFilter(user: SessionUser, buildingIdColumn: AnyPgColumn): Promise<SQL | undefined> {
  const ids = await accessibleBuildingIds(user);
  if (ids === "all") return undefined;
  if (ids.length === 0) return inArray(buildingIdColumn, ["00000000-0000-0000-0000-000000000000"]);
  return inArray(buildingIdColumn, ids);
}

export async function canAccessBuilding(user: SessionUser, buildingId: string): Promise<boolean> {
  const ids = await accessibleBuildingIds(user);
  return ids === "all" || ids.includes(buildingId);
}

/** Ném lỗi nếu user không được truy cập tòa này. */
export async function assertBuildingAccess(user: SessionUser, buildingId: string) {
  if (!(await canAccessBuilding(user, buildingId))) throw new ForbiddenError("Bạn không có quyền với tòa nhà này.");
}

/** Lấy phòng + kiểm tra quyền truy cập theo tòa. Trả về phòng (kèm buildingId). */
export async function assertRoomAccess(user: SessionUser, roomId: string) {
  const db = await getDb();
  const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1);
  if (!room) throw new NotFoundError("Không tìm thấy phòng.");
  await assertBuildingAccess(user, room.buildingId);
  return room;
}
