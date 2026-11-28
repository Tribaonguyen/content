import "server-only";
import { eq } from "drizzle-orm";
import { getDb, type DB } from "@/db";
import { rooms, type RoomStatus } from "@/db/schema/core";
import { ROOM_STATUS } from "@/core/labels";
import { logActivity } from "@/core/activity";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

/**
 * Đổi trạng thái phòng + tự ghi nhật ký. Mọi module muốn đổi rooms.status PHẢI dùng hàm này
 * (vd: lập HĐ → occupied/reserved, khách báo trả → notice, trả phòng → vacant, khóa bảo trì → maintenance).
 */
export async function setRoomStatus(
  input: { roomId: string; status: RoomStatus; availableFrom?: string | null; userId: string; reason?: string },
  tx?: Tx,
) {
  const db = tx ?? (await getDb());
  const [room] = await db.select().from(rooms).where(eq(rooms.id, input.roomId)).limit(1);
  if (!room) return;
  if (room.status === input.status && (input.availableFrom ?? null) === (room.availableFrom ?? null)) return;
  await db.update(rooms).set({
    status: input.status,
    availableFrom: input.status === "notice" ? input.availableFrom ?? null : null,
    updatedAt: new Date(),
  }).where(eq(rooms.id, input.roomId));
  await logActivity({
    buildingId: room.buildingId,
    roomId: room.id,
    category: "system",
    title: `Phòng ${room.code}: ${ROOM_STATUS[room.status].label} → ${ROOM_STATUS[input.status].label}`,
    content: input.reason ?? null,
    userId: input.userId,
    refType: "room",
    refId: room.id,
  }, tx);
}
