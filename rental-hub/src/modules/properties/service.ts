import "server-only";
import { and, eq, isNull, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { buildings, investors, rooms } from "@/db/schema/core";
import { contracts } from "@/db/schema/customers";
import { assertCan, type SessionUser } from "@/core/auth/session";
import { assertBuildingAccess, assertRoomAccess } from "@/core/scope";
import { BusinessError, ForbiddenError, NotFoundError } from "@/core/errors";
import { writeAudit } from "@/core/audit";
import { logActivity } from "@/core/activity";
import { setRoomStatus } from "@/core/room-status";
import { ROOM_STATUS } from "@/core/labels";
import { checkManualStatusChange, generateRoomCodes, isUuid, mergeFeatures, splitExistingCodes } from "./logic";
import type { BuildingInput, BulkRoomsInput, RoomInput, RoomStatusInput } from "./schemas";
import { photoFolderValue } from "./schemas";

/** Lỗi nghiệp vụ gắn với 1 ô nhập (vd trùng mã) — action hiển thị ngay dưới ô đó. */
export class FieldError extends BusinessError {
  constructor(message: string, readonly field = "code") {
    super(message);
    this.name = "FieldError";
  }
}

/** Lỗi vi phạm unique của Postgres (có thể bị Drizzle bọc trong `cause`). */
function isUniqueViolation(e: unknown): boolean {
  let cur: unknown = e;
  for (let i = 0; i < 5 && cur && typeof cur === "object"; i++) {
    if ((cur as { code?: unknown }).code === "23505") return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}

/** Các trường khác nhau giữa bản cũ và mới (để ghi audit gọn). */
function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>) {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const [k, v] of Object.entries(after)) {
    if (JSON.stringify(before[k] ?? null) !== JSON.stringify(v ?? null)) changes[k] = { from: before[k] ?? null, to: v ?? null };
  }
  return changes;
}

async function activeBuildingOrThrow(id: string) {
  const db = await getDb();
  const [b] = await db.select().from(buildings).where(and(eq(buildings.id, id), isNull(buildings.archivedAt))).limit(1);
  if (!b) throw new NotFoundError("Không tìm thấy tòa nhà.");
  return b;
}

async function assertInvestorUsable(user: SessionUser, investorId: string) {
  if (user.role !== "admin" && !user.scope.investorIds.includes(investorId)) {
    throw new ForbiddenError("Bạn không có quyền với chủ đầu tư này.");
  }
  const db = await getDb();
  const [inv] = await db.select({ id: investors.id }).from(investors)
    .where(and(eq(investors.id, investorId), isNull(investors.archivedAt))).limit(1);
  if (!inv) throw new BusinessError("Chủ đầu tư không tồn tại hoặc đã ngừng hoạt động.");
}

async function assertBuildingCodeFree(code: string, exceptId?: string) {
  const db = await getDb();
  const [dup] = await db.select({ id: buildings.id }).from(buildings)
    .where(and(eq(buildings.code, code), exceptId ? ne(buildings.id, exceptId) : undefined)).limit(1);
  if (dup) throw new FieldError(`Mã tòa “${code}” đã được dùng cho tòa khác. Vui lòng chọn mã khác.`);
}

async function assertRoomCodeFree(buildingId: string, code: string, exceptId?: string) {
  const db = await getDb();
  const [dup] = await db.select({ id: rooms.id }).from(rooms)
    .where(and(eq(rooms.buildingId, buildingId), eq(rooms.code, code), exceptId ? ne(rooms.id, exceptId) : undefined)).limit(1);
  if (dup) throw new FieldError(`Mã phòng “${code}” đã có trong tòa này.`);
}

/* ============================== Tòa nhà ============================== */

const buildingValues = (input: BuildingInput) => ({
  code: input.code,
  name: input.name,
  propertyType: input.propertyType,
  address: input.address,
  wardNew: input.wardNew,
  wardOld: input.wardOld,
  districtOld: input.districtOld,
  city: input.city,
  marketZone: input.marketZone,
  floors: input.floors,
  billingDay: input.billingDay,
  dueDay: input.dueDay,
  prorateRent: input.prorateRent,
  bankBin: input.bankBin,
  bankAccountNo: input.bankAccountNo,
  bankAccountName: input.bankAccountName,
  managerName: input.managerName,
  managerPhone: input.managerPhone,
  note: input.note,
  ...photoFolderValue(input),
});

export async function createBuildingService(user: SessionUser, input: BuildingInput): Promise<string> {
  assertCan(user, "building.create");
  if (!input.investorId) throw new FieldError("Chọn chủ đầu tư.", "investorId");
  await assertInvestorUsable(user, input.investorId);
  await assertBuildingCodeFree(input.code);
  const db = await getDb();
  try {
    return await db.transaction(async (tx) => {
      const [b] = await tx.insert(buildings).values({ ...buildingValues(input), investorId: input.investorId! }).returning({ id: buildings.id });
      await writeAudit({
        userId: user.id, action: "building.create", entityType: "building", entityId: b.id, buildingId: b.id,
        data: { code: input.code, name: input.name, investorId: input.investorId },
      }, tx);
      return b.id;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new FieldError(`Mã tòa “${input.code}” đã tồn tại.`);
    throw e;
  }
}

export async function updateBuildingService(user: SessionUser, id: string, input: BuildingInput): Promise<void> {
  assertCan(user, "building.manage");
  if (!isUuid(id)) throw new NotFoundError("Không tìm thấy tòa nhà.");
  await assertBuildingAccess(user, id);
  const before = await activeBuildingOrThrow(id);
  // Chỉ admin được chuyển tòa sang CĐT khác
  const investorId = user.role === "admin" && input.investorId ? input.investorId : before.investorId;
  if (investorId !== before.investorId) await assertInvestorUsable(user, investorId);
  if (input.code !== before.code) await assertBuildingCodeFree(input.code, id);
  const values = { ...buildingValues(input), investorId };
  const changes = diff(before, values);
  if (!Object.keys(changes).length) return;
  const db = await getDb();
  try {
    await db.transaction(async (tx) => {
      await tx.update(buildings).set(values).where(eq(buildings.id, id));
      await writeAudit({ userId: user.id, action: "building.update", entityType: "building", entityId: id, buildingId: id, data: changes }, tx);
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new FieldError(`Mã tòa “${input.code}” đã tồn tại.`);
    throw e;
  }
}

/* ============================== Phòng ============================== */

const roomValues = (input: Omit<RoomInput, "code" | "floor" | "features" | "note" | "photoFolderUrl" | "hasPhotoFolderUrl">) => ({
  roomType: input.roomType,
  areaM2: input.areaM2,
  listPrice: input.listPrice ?? 0,
  floorPrice: input.floorPrice,
  depositAmount: input.depositAmount ?? input.listPrice ?? 0,
  maxOccupants: input.maxOccupants,
});

export async function createRoomService(user: SessionUser, buildingId: string, input: RoomInput): Promise<string> {
  assertCan(user, "room.manage");
  if (!isUuid(buildingId)) throw new NotFoundError("Không tìm thấy tòa nhà.");
  await assertBuildingAccess(user, buildingId);
  await activeBuildingOrThrow(buildingId);
  await assertRoomCodeFree(buildingId, input.code);
  const db = await getDb();
  try {
    return await db.transaction(async (tx) => {
      const [r] = await tx.insert(rooms).values({
        buildingId,
        code: input.code,
        floor: input.floor,
        ...roomValues(input),
        features: input.features,
        note: input.note,
        ...photoFolderValue(input),
        status: "vacant",
      }).returning({ id: rooms.id });
      await writeAudit({
        userId: user.id, action: "room.create", entityType: "room", entityId: r.id, buildingId,
        data: { code: input.code, listPrice: input.listPrice, floorPrice: input.floorPrice, depositAmount: input.depositAmount ?? input.listPrice },
      }, tx);
      return r.id;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new FieldError(`Mã phòng “${input.code}” đã có trong tòa này.`);
    throw e;
  }
}

export async function updateRoomService(user: SessionUser, roomId: string, input: RoomInput): Promise<void> {
  assertCan(user, "room.manage");
  if (!isUuid(roomId)) throw new NotFoundError("Không tìm thấy phòng.");
  const before = await assertRoomAccess(user, roomId);
  if (before.archivedAt) throw new NotFoundError("Không tìm thấy phòng.");
  if (input.code !== before.code) await assertRoomCodeFree(before.buildingId, input.code, roomId);
  const values = {
    code: input.code,
    floor: input.floor,
    ...roomValues(input),
    features: mergeFeatures(before.features, input.features),
    note: input.note,
    ...photoFolderValue(input),
  };
  const changes = diff(before, values);
  if (!Object.keys(changes).length) return;
  const db = await getDb();
  try {
    await db.transaction(async (tx) => {
      await tx.update(rooms).set({ ...values, updatedAt: new Date() }).where(eq(rooms.id, roomId));
      await writeAudit({ userId: user.id, action: "room.update", entityType: "room", entityId: roomId, buildingId: before.buildingId, data: changes }, tx);
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new FieldError(`Mã phòng “${input.code}” đã có trong tòa này.`);
    throw e;
  }
}

/**
 * Tạo nhanh nhiều phòng theo mẫu {tầng}{số 2 chữ số}. Mã đã tồn tại trong tòa (kể cả phòng đã lưu trữ) được bỏ qua.
 * Trả về danh sách mã đã tạo & mã bị bỏ qua.
 */
export async function bulkCreateRoomsService(
  user: SessionUser,
  input: BulkRoomsInput,
): Promise<{ created: string[]; skipped: string[] }> {
  assertCan(user, "room.manage");
  await assertBuildingAccess(user, input.buildingId);
  const building = await activeBuildingOrThrow(input.buildingId);
  const planned = generateRoomCodes(input);
  if (!planned.length) throw new BusinessError("Thông số tầng/số phòng không hợp lệ — không sinh được mã phòng nào.");

  const db = await getDb();
  const existing = await db.select({ code: rooms.code }).from(rooms).where(eq(rooms.buildingId, input.buildingId));
  const { toCreate } = splitExistingCodes(planned, existing.map((r) => r.code));

  const created = toCreate.length
    ? await db.transaction(async (tx) => {
        const inserted = await tx.insert(rooms).values(toCreate.map((p) => ({
          buildingId: input.buildingId,
          code: p.code,
          floor: p.floor,
          ...roomValues(input),
          status: "vacant" as const,
        })))
          .onConflictDoNothing({ target: [rooms.buildingId, rooms.code] })
          .returning({ code: rooms.code });
        const codes = inserted.map((r) => r.code);
        if (codes.length) {
          await writeAudit({
            userId: user.id, action: "room.bulk_create", entityType: "building", entityId: input.buildingId, buildingId: input.buildingId,
            data: { count: codes.length, codes, listPrice: input.listPrice, floorPrice: input.floorPrice, depositAmount: input.depositAmount ?? input.listPrice },
          }, tx);
          await logActivity({
            buildingId: input.buildingId,
            category: "system",
            severity: "low",
            title: `Tạo nhanh ${codes.length} phòng tại ${building.code}`,
            content: `Các phòng: ${codes.join(", ")}`,
            userId: user.id,
            refType: "building",
            refId: input.buildingId,
          }, tx);
        }
        return codes;
      })
    : [];
  const createdSet = new Set(created);
  return { created, skipped: planned.map((p) => p.code).filter((c) => !createdSet.has(c)) };
}

/**
 * Đổi trạng thái thủ công: chỉ khóa bảo trì (→ maintenance) hoặc mở khóa (maintenance → vacant),
 * và chỉ khi phòng không có hợp đồng active. Đi qua setRoomStatus (tự ghi nhật ký).
 */
export async function changeRoomStatusService(user: SessionUser, input: RoomStatusInput): Promise<void> {
  assertCan(user, "room.manage");
  const room = await assertRoomAccess(user, input.roomId);
  if (room.archivedAt) throw new NotFoundError("Không tìm thấy phòng.");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [current] = await tx.select({ status: rooms.status }).from(rooms).where(eq(rooms.id, room.id)).limit(1);
    const [active] = await tx.select({ id: contracts.id }).from(contracts)
      .where(and(eq(contracts.roomId, room.id), eq(contracts.status, "active"))).limit(1);
    const check = checkManualStatusChange(current.status, input.status, !!active);
    if (!check.ok) throw new BusinessError(check.reason);
    await setRoomStatus({
      roomId: room.id,
      status: input.status,
      userId: user.id,
      reason: input.reason ?? (input.status === "maintenance"
        ? `Khóa bảo trì thủ công (trước đó: ${ROOM_STATUS[current.status].label})`
        : "Mở khóa bảo trì — phòng sẵn sàng cho thuê"),
    }, tx);
  });
}
