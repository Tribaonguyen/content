import "server-only";
import { getDb, type DB } from "@/db";
import { logbookEntries, type LogCategory, type LogSeverity } from "@/db/schema/logbook";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

/**
 * Ghi 1 dòng vào NHẬT KÝ tòa/phòng từ bất kỳ module nào (sự kiện hệ thống).
 * Vd: nhận phòng, trả phòng, phát hành hóa đơn, thu tiền, đổi trạng thái phòng.
 * Đây là cầu nối giữa các module — module Nhật ký hiển thị, module khác chỉ ghi.
 */
export async function logActivity(
  input: {
    buildingId: string;
    roomId?: string | null;
    category: LogCategory;
    title: string;
    content?: string | null;
    severity?: LogSeverity;
    userId?: string | null;
    refType?: string;
    refId?: string;
    occurredAt?: Date;
  },
  tx?: Tx,
) {
  const db = tx ?? (await getDb());
  await db.insert(logbookEntries).values({
    buildingId: input.buildingId,
    roomId: input.roomId ?? null,
    category: input.category,
    title: input.title,
    content: input.content ?? null,
    severity: input.severity ?? "normal",
    status: null,
    isSystem: true,
    refType: input.refType ?? null,
    refId: input.refId ?? null,
    createdBy: input.userId ?? null,
    occurredAt: input.occurredAt ?? new Date(),
  });
}
