import "server-only";
import { getDb, type DB } from "@/db";
import { auditLogs } from "@/db/schema/core";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

/** Ghi nhật ký kiểm toán (bắt buộc cho thao tác tiền: hóa đơn, phiếu thu, cọc, hợp đồng). */
export async function writeAudit(
  input: {
    userId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    buildingId?: string | null;
    data?: Record<string, unknown>;
  },
  tx?: Tx,
) {
  const db = tx ?? (await getDb());
  await db.insert(auditLogs).values({
    userId: input.userId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    buildingId: input.buildingId ?? null,
    data: input.data ?? null,
  });
}
