import "server-only";
import { and, count, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { attachments, buildings, rooms } from "@/db/schema/core";
import { logbookEntries, type LogSeverity } from "@/db/schema/logbook";
import { assertCan, can, type SessionUser } from "@/core/auth/session";
import { assertBuildingAccess, scopeFilter } from "@/core/scope";
import { saveAttachment } from "@/core/storage";
import { BusinessError, ForbiddenError, NotFoundError } from "@/core/errors";
import { formatVND } from "@/core/format";
import { LOG_STATUS } from "@/core/labels";
import {
  ATTACHMENT_ENTITY, MAX_PHOTOS_PER_ENTRY, UNRESOLVED_STATUSES, WORKFLOW_REF_TYPE, canTransition, initialStatus, isUuid, validatePhotos,
} from "./logic";
import { createEntrySchema, reopenSchema, resolveSchema } from "./validation";
import { listAssigneesByBuilding } from "./queries";

/**
 * NGHIỆP VỤ NHẬT KÝ — hàm (user, input) độc lập với cookie/request để test được.
 * Mọi hàm tự kiểm tra quyền thao tác (assertCan) + phạm vi dữ liệu (assertBuildingAccess / scopeFilter).
 * Server action (actions.ts) chỉ là lớp mỏng gọi vào đây.
 */

type Db = Awaited<ReturnType<typeof getDb>>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

function checkPhotos(files: File[]) {
  const err = validatePhotos(files);
  if (err) throw new BusinessError(err);
}

async function savePhotos(user: SessionUser, entryId: string, buildingId: string, files: File[]) {
  for (const file of files) {
    await saveAttachment({ file, entityType: ATTACHMENT_ENTITY, entityId: entryId, buildingId, userId: user.id });
  }
}

/** Ghi 1 mốc xử lý (dòng con, ẩn khỏi dòng thời gian, hiện ở "Lịch xử lý" của nhật ký gốc). */
async function addWorkflowEvent(
  db: Db | Tx,
  user: SessionUser,
  entry: { id: string; buildingId: string; roomId: string | null; severity: LogSeverity },
  title: string,
  content?: string | null,
) {
  await db.insert(logbookEntries).values({
    buildingId: entry.buildingId,
    roomId: entry.roomId,
    category: "system",
    title,
    content: content ?? null,
    severity: entry.severity,
    status: null,
    isSystem: true,
    refType: WORKFLOW_REF_TYPE,
    refId: entry.id,
    createdBy: user.id,
    occurredAt: new Date(),
  });
}

/** Tạo nhật ký ghi tay. Trả về id. */
export async function createLogEntry(user: SessionUser, raw: Record<string, unknown>, files: File[] = []): Promise<string> {
  assertCan(user, "logbook.write");
  const input = createEntrySchema.parse(raw);
  await assertBuildingAccess(user, input.buildingId);
  const db = await getDb();

  const [building] = await db.select({ id: buildings.id, investorId: buildings.investorId, archivedAt: buildings.archivedAt })
    .from(buildings).where(eq(buildings.id, input.buildingId)).limit(1);
  if (!building) throw new NotFoundError("Không tìm thấy tòa nhà.");
  if (building.archivedAt) throw new BusinessError("Tòa nhà đã ngừng hoạt động.");

  if (input.roomId) {
    const [room] = await db.select({ buildingId: rooms.buildingId, archivedAt: rooms.archivedAt })
      .from(rooms).where(eq(rooms.id, input.roomId)).limit(1);
    if (!room || room.buildingId !== input.buildingId) throw new BusinessError("Phòng không thuộc tòa nhà đã chọn.");
    if (room.archivedAt) throw new BusinessError("Phòng đã ngừng hoạt động.");
  }

  if (input.assignedTo) {
    const eligible = (await listAssigneesByBuilding([building]))[building.id] ?? [];
    if (!eligible.some((a) => a.id === input.assignedTo)) {
      throw new BusinessError("Người phụ trách phải là kỹ thuật/quản lý đang hoạt động có quyền với tòa này.");
    }
  }

  checkPhotos(files);

  const now = new Date();
  const status = initialStatus(input.category, input.status);
  const [row] = await db.insert(logbookEntries).values({
    buildingId: input.buildingId,
    roomId: input.roomId ?? null,
    category: input.category,
    title: input.title,
    content: input.content ?? null,
    severity: input.severity,
    status,
    cost: input.cost ?? null,
    occurredAt: input.occurredAt ?? now,
    assignedTo: input.assignedTo ?? null,
    resolvedAt: status === "resolved" ? now : null,
    resolvedBy: status === "resolved" ? user.id : null,
    isSystem: false,
    createdBy: user.id,
  }).returning({ id: logbookEntries.id });

  await savePhotos(user, row.id, input.buildingId, files);
  return row.id;
}

/** Lấy nhật ký theo id trong phạm vi user — ngoài phạm vi/không tồn tại → NotFoundError. */
async function loadEntry(user: SessionUser, id: string) {
  if (!isUuid(id)) throw new NotFoundError("Không tìm thấy nhật ký.");
  const db = await getDb();
  const [entry] = await db.select().from(logbookEntries)
    .where(and(eq(logbookEntries.id, id), await scopeFilter(user, logbookEntries.buildingId)))
    .limit(1);
  if (!entry || entry.refType === WORKFLOW_REF_TYPE) throw new NotFoundError("Không tìm thấy nhật ký.");
  await assertBuildingAccess(user, entry.buildingId);
  return entry;
}

function assertManual(entry: { isSystem: boolean }) {
  if (entry.isSystem) throw new BusinessError("Nhật ký do hệ thống tự ghi — chỉ được xem.");
}

/** Bắt đầu xử lý: Chưa xử lý → Đang xử lý (chưa có người phụ trách thì nhận luôn). */
export async function startLogEntry(user: SessionUser, id: string) {
  assertCan(user, "logbook.resolve");
  const entry = await loadEntry(user, id);
  assertManual(entry);
  if (!canTransition(entry.status, "start")) {
    throw new BusinessError(`Không thể bắt đầu xử lý khi đang ở trạng thái "${entry.status ? LOG_STATUS[entry.status].label : "không theo dõi"}".`);
  }
  const db = await getDb();
  await db.transaction(async (tx) => {
    const updated = await tx.update(logbookEntries)
      .set({ status: "in_progress", assignedTo: entry.assignedTo ?? user.id })
      .where(and(eq(logbookEntries.id, entry.id), eq(logbookEntries.status, "open")))
      .returning({ id: logbookEntries.id });
    if (updated.length === 0) throw new BusinessError("Nhật ký vừa được người khác cập nhật, vui lòng tải lại.");
    await addWorkflowEvent(tx, user, entry, "Bắt đầu xử lý");
  });
}

/** Hoàn tất: bắt buộc ghi chú kết quả; cập nhật chi phí (nếu nhập) và thêm ảnh sau sửa. */
export async function resolveLogEntry(user: SessionUser, id: string, raw: Record<string, unknown>, files: File[] = []) {
  assertCan(user, "logbook.resolve");
  const input = resolveSchema.parse(raw);
  const entry = await loadEntry(user, id);
  assertManual(entry);
  if (!canTransition(entry.status, "resolve")) throw new BusinessError("Nhật ký này không ở trạng thái cần xử lý.");
  checkPhotos(files);
  await assertPhotoCapacity(entry.id, files.length);

  const db = await getDb();
  const now = new Date();
  await db.transaction(async (tx) => {
    const updated = await tx.update(logbookEntries)
      .set({
        status: "resolved",
        resolvedAt: now,
        resolvedBy: user.id,
        resolutionNote: input.resolutionNote,
        ...(input.cost !== undefined ? { cost: input.cost } : {}),
      })
      .where(and(eq(logbookEntries.id, entry.id), inArray(logbookEntries.status, [...UNRESOLVED_STATUSES])))
      .returning({ id: logbookEntries.id });
    if (updated.length === 0) throw new BusinessError("Nhật ký vừa được người khác cập nhật, vui lòng tải lại.");
    const extra = [
      input.cost !== undefined && input.cost !== entry.cost ? `Chi phí: ${formatVND(input.cost)}` : null,
      files.length ? `Kèm ${files.length} ảnh sau xử lý` : null,
    ].filter(Boolean).join(" · ");
    await addWorkflowEvent(tx, user, entry, "Hoàn tất xử lý", extra ? `${input.resolutionNote}\n${extra}` : input.resolutionNote);
  });
  await savePhotos(user, entry.id, entry.buildingId, files);
}

/** Mở lại: Đã xử lý → Chưa xử lý (lịch sử kết quả cũ vẫn giữ ở "Lịch xử lý"). */
export async function reopenLogEntry(user: SessionUser, id: string, raw: Record<string, unknown> = {}) {
  assertCan(user, "logbook.resolve");
  const input = reopenSchema.parse(raw);
  const entry = await loadEntry(user, id);
  assertManual(entry);
  if (!canTransition(entry.status, "reopen")) throw new BusinessError("Chỉ mở lại được nhật ký đã xử lý.");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const updated = await tx.update(logbookEntries)
      .set({ status: "open", resolvedAt: null, resolvedBy: null, resolutionNote: null })
      .where(and(eq(logbookEntries.id, entry.id), eq(logbookEntries.status, "resolved")))
      .returning({ id: logbookEntries.id });
    if (updated.length === 0) throw new BusinessError("Nhật ký vừa được người khác cập nhật, vui lòng tải lại.");
    await addWorkflowEvent(tx, user, entry, "Mở lại", input.reason ?? null);
  });
}

async function assertPhotoCapacity(entryId: string, adding: number) {
  if (adding === 0) return;
  const db = await getDb();
  const [row] = await db.select({ n: count() }).from(attachments)
    .where(and(eq(attachments.entityType, ATTACHMENT_ENTITY), eq(attachments.entityId, entryId)));
  if ((row?.n ?? 0) + adding > MAX_PHOTOS_PER_ENTRY) {
    throw new BusinessError(`Mỗi nhật ký tối đa ${MAX_PHOTOS_PER_ENTRY} ảnh.`);
  }
}

/** Người tạo nhật ký (hoặc người có quyền logbook.write) được thêm ảnh. */
export function canAddPhotos(user: SessionUser, entry: { createdBy: string | null; isSystem: boolean }) {
  return !entry.isSystem && (entry.createdBy === user.id || can(user, "logbook.write"));
}

/** Thêm ảnh hiện trường vào nhật ký. Trả về số ảnh đã lưu. */
export async function addLogPhotos(user: SessionUser, id: string, files: File[]) {
  const entry = await loadEntry(user, id);
  assertManual(entry);
  if (!canAddPhotos(user, entry)) throw new ForbiddenError();
  if (files.length === 0) throw new BusinessError("Chọn hoặc chụp ít nhất 1 ảnh.");
  checkPhotos(files);
  await assertPhotoCapacity(entry.id, files.length);
  await savePhotos(user, entry.id, entry.buildingId, files);
  await addWorkflowEvent(await getDb(), user, entry, `Thêm ${files.length} ảnh`);
  return files.length;
}
