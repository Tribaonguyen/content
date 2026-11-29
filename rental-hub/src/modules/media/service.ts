import "server-only";
import { and, eq, gt, inArray, max, min, count } from "drizzle-orm";
import { getDb } from "@/db";
import { attachments, buildings, rooms } from "@/db/schema/core";
import { shareCollections, shareItems } from "@/db/schema/sales";
import { assertCan, type SessionUser } from "@/core/auth/session";
import { assertBuildingAccess, assertRoomAccess } from "@/core/scope";
import { attachmentMeta, saveAttachment, type AttachmentMeta } from "@/core/storage";
import { writeAudit } from "@/core/audit";
import { BusinessError, NotFoundError } from "@/core/errors";
import { isShareToken } from "@/modules/sales/logic";
import { listDriveFolder, type DriveDeps } from "./drive";
import {
  DRIVE_IMPORT_LIMIT, MAX_PHOTOS_PER_ENTITY, isImageFileName, MAX_UPLOAD_FILES, comparePhotos, driveFolderUrl, driveImageUrl, guessMimeType,
  parseDriveLink, parseDriveLinks, planDriveImport, validateUpload, type DriveFile, type PhotoEntity,
} from "./logic";
import { toPhoto, type PhotoView } from "./urls";

/**
 * NGHIỆP VỤ ẢNH phòng/tòa — hàm (user, ...) độc lập request để test được.
 * Quyền: xem = room.view / building.view; thêm/xóa/đặt bìa = room.manage (ảnh phòng) / building.manage (ảnh tòa).
 * Phạm vi: assertRoomAccess / assertBuildingAccess TRƯỚC mọi đọc/ghi.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
const isPhotoEntity = (s: unknown): s is PhotoEntity => s === "room" || s === "building";

export type EntityCtx = { entity: PhotoEntity; id: string; buildingId: string; photoFolderUrl: string | null };

/** Kiểm tra quyền + phạm vi với phòng/tòa, trả về ngữ cảnh. Id lạ → NotFoundError. */
export async function entityContext(user: SessionUser, entity: PhotoEntity, id: string, mode: "view" | "manage"): Promise<EntityCtx> {
  if (!isPhotoEntity(entity) || !isUuid(id)) throw new NotFoundError("Không tìm thấy.");
  if (entity === "room") {
    assertCan(user, mode === "view" ? "room.view" : "room.manage");
    const room = await assertRoomAccess(user, id);
    if (room.archivedAt) throw new NotFoundError("Không tìm thấy phòng.");
    return { entity, id, buildingId: room.buildingId, photoFolderUrl: room.photoFolderUrl ?? null };
  }
  assertCan(user, mode === "view" ? "building.view" : "building.manage");
  await assertBuildingAccess(user, id);
  const db = await getDb();
  const [b] = await db.select({ id: buildings.id, photoFolderUrl: buildings.photoFolderUrl, archivedAt: buildings.archivedAt })
    .from(buildings).where(eq(buildings.id, id)).limit(1);
  if (!b || b.archivedAt) throw new NotFoundError("Không tìm thấy tòa nhà.");
  return { entity, id, buildingId: id, photoFolderUrl: b.photoFolderUrl ?? null };
}

async function photoRows(entity: PhotoEntity, id: string): Promise<AttachmentMeta[]> {
  const db = await getDb();
  const rows = await db.select(attachmentMeta).from(attachments)
    .where(and(eq(attachments.entityType, entity), eq(attachments.entityId, id)));
  return rows.sort(comparePhotos);
}

/** Ảnh của phòng/tòa cho người xem (đã kiểm tra quyền + phạm vi). */
export async function listEntityPhotos(user: SessionUser, entity: PhotoEntity, id: string): Promise<{ ctx: EntityCtx; photos: PhotoView[] }> {
  const ctx = await entityContext(user, entity, id, "view");
  const rows = await photoRows(entity, id);
  return { ctx, photos: rows.map(toPhoto) };
}

async function nextSortOrder(entity: PhotoEntity, id: string): Promise<{ next: number; total: number }> {
  const db = await getDb();
  const [r] = await db.select({ m: max(attachments.sortOrder), n: count() }).from(attachments)
    .where(and(eq(attachments.entityType, entity), eq(attachments.entityId, id)));
  return { next: r?.m === null || r?.m === undefined ? 0 : Number(r.m) + 1, total: Number(r?.n ?? 0) };
}

/** Tải ảnh lên (đã nén phía trình duyệt). Trả số ảnh đã lưu. */
export async function uploadPhotos(user: SessionUser, entity: PhotoEntity, id: string, files: File[]): Promise<number> {
  const ctx = await entityContext(user, entity, id, "manage");
  const list = files.filter((f) => f && f.size > 0);
  if (list.length === 0) throw new BusinessError("Chưa chọn ảnh nào.");
  if (list.length > MAX_UPLOAD_FILES) throw new BusinessError(`Tối đa ${MAX_UPLOAD_FILES} ảnh mỗi lần gửi.`);
  const blob = !!process.env.BLOB_READ_WRITE_TOKEN?.trim();
  for (const f of list) {
    const err = validateUpload({ size: f.size, type: f.type, name: f.name }, { blob, imagesOnly: true });
    if (err) throw new BusinessError(err);
  }
  const { next, total } = await nextSortOrder(entity, id);
  if (total + list.length > MAX_PHOTOS_PER_ENTITY) throw new BusinessError(`Mỗi ${entity === "room" ? "phòng" : "tòa"} tối đa ${MAX_PHOTOS_PER_ENTITY} ảnh.`);
  const saved: string[] = [];
  for (const [i, file] of list.entries()) {
    const row = await saveAttachment({ file, entityType: entity, entityId: id, buildingId: ctx.buildingId, userId: user.id, sortOrder: next + i });
    saved.push(row.id);
  }
  await writeAudit({ userId: user.id, action: "photo.add", entityType: entity, entityId: id, buildingId: ctx.buildingId, data: { count: saved.length } });
  return saved.length;
}

export type DriveImportResult = { added: number; skippedExisting: number; overLimit: number; folderSaved: boolean };

/**
 * Nhập ảnh từ Google Drive: dán link THƯ MỤC (đã chia sẻ công khai) hoặc nhiều link FILE ảnh.
 * Mỗi ảnh = 1 dòng attachments storage='drive' (không tải bytes về). Bỏ trùng theo driveFileId. Tối đa 60 ảnh/lần.
 * Link thư mục đầu tiên được lưu vào photoFolderUrl để "Đồng bộ lại".
 */
export async function importFromDrive(user: SessionUser, entity: PhotoEntity, id: string, text: string, deps: DriveDeps = {}): Promise<DriveImportResult> {
  const ctx = await entityContext(user, entity, id, "manage");
  const links = parseDriveLinks(text);
  if (links.folders.length === 0 && links.files.length === 0) {
    throw new BusinessError(links.invalid.length
      ? "Link không phải link Google Drive hợp lệ. Dán link thư mục dạng drive.google.com/drive/folders/... hoặc link từng ảnh."
      : "Dán link thư mục hoặc link ảnh Google Drive.");
  }
  if (links.folders.length > 3) throw new BusinessError("Mỗi lần chỉ nhập tối đa 3 thư mục.");
  const found: DriveFile[] = [];
  for (const folderId of links.folders) found.push(...(await listDriveFolder(folderId, deps)));
  for (const fileId of links.files) found.push({ id: fileId, name: `anh-drive-${fileId.slice(0, 8)}.jpg`, mimeType: "image/jpeg" });

  if (found.length === 0 || !found.some((f) => (f.mimeType ? f.mimeType.startsWith("image/") : isImageFileName(f.name)))) {
    throw new BusinessError(links.folders.length
      ? "Không tìm thấy ảnh nào trong thư mục (chỉ nhận JPG, PNG, WEBP, HEIC). Kiểm tra lại thư mục hoặc quyền chia sẻ."
      : "Không có ảnh hợp lệ để nhập.");
  }
  const result = await saveDriveFiles(user, ctx, found);
  let folderSaved = false;
  if (links.folders.length > 0) {
    const url = driveFolderUrl(links.folders[0]);
    if (url !== ctx.photoFolderUrl) {
      await saveFolderUrl(ctx, url);
      folderSaved = true;
    }
  }
  return { ...result, folderSaved };
}

/** Đồng bộ lại từ thư mục Drive đã lưu: chỉ THÊM ảnh mới, không xóa ảnh cũ. */
export async function syncFromDrive(user: SessionUser, entity: PhotoEntity, id: string, deps: DriveDeps = {}): Promise<DriveImportResult> {
  const ctx = await entityContext(user, entity, id, "manage");
  const link = ctx.photoFolderUrl ? parseDriveLink(ctx.photoFolderUrl) : null;
  if (!link || link.kind !== "folder") throw new BusinessError("Chưa có link thư mục Drive. Bấm “Lấy ảnh từ Drive” và dán link thư mục trước.");
  const files = await listDriveFolder(link.id, deps);
  const result = await saveDriveFiles(user, ctx, files);
  if (result.added === 0 && files.length === 0) throw new BusinessError("Không tìm thấy ảnh nào trong thư mục Drive.");
  return { ...result, folderSaved: false };
}

async function saveDriveFiles(user: SessionUser, ctx: EntityCtx, files: DriveFile[]) {
  const db = await getDb();
  const existing = await db.select({ driveFileId: attachments.driveFileId }).from(attachments)
    .where(and(eq(attachments.entityType, ctx.entity), eq(attachments.entityId, ctx.id), eq(attachments.storage, "drive")));
  const { next, total } = await nextSortOrder(ctx.entity, ctx.id);
  const room = Math.max(0, MAX_PHOTOS_PER_ENTITY - total);
  const plan = planDriveImport(files, existing.flatMap((e) => (e.driveFileId ? [e.driveFileId] : [])), Math.min(DRIVE_IMPORT_LIMIT, room));
  if (plan.toAdd.length > 0) {
    await db.insert(attachments).values(plan.toAdd.map((f, i) => ({
      entityType: ctx.entity,
      entityId: ctx.id,
      buildingId: ctx.buildingId,
      fileName: (f.name || `anh-drive-${f.id.slice(0, 8)}.jpg`).slice(0, 200),
      storage: "drive",
      driveFileId: f.id,
      externalUrl: driveImageUrl(f.id),
      mimeType: f.mimeType?.startsWith("image/") ? f.mimeType : guessMimeType(f.name),
      sizeBytes: 0,
      sortOrder: next + i,
      uploadedBy: user.id,
    })));
    await writeAudit({ userId: user.id, action: "photo.import_drive", entityType: ctx.entity, entityId: ctx.id, buildingId: ctx.buildingId, data: { count: plan.toAdd.length } });
  }
  return { added: plan.toAdd.length, skippedExisting: plan.skippedExisting, overLimit: plan.overLimit };
}

async function saveFolderUrl(ctx: EntityCtx, url: string) {
  const db = await getDb();
  if (ctx.entity === "room") await db.update(rooms).set({ photoFolderUrl: url }).where(eq(rooms.id, ctx.id));
  else await db.update(buildings).set({ photoFolderUrl: url }).where(eq(buildings.id, ctx.id));
}

/** Lấy ảnh theo id + kiểm tra quyền quản lý với phòng/tòa sở hữu. Chỉ ảnh phòng/tòa (không đụng ảnh nhật ký...). */
async function managedPhoto(user: SessionUser, attachmentId: string) {
  if (!isUuid(attachmentId)) throw new NotFoundError("Không tìm thấy ảnh.");
  const db = await getDb();
  const [att] = await db.select(attachmentMeta).from(attachments).where(eq(attachments.id, attachmentId)).limit(1);
  if (!att || !isPhotoEntity(att.entityType)) throw new NotFoundError("Không tìm thấy ảnh.");
  const ctx = await entityContext(user, att.entityType, att.entityId, "manage");
  if (ctx.buildingId !== att.buildingId) throw new NotFoundError("Không tìm thấy ảnh.");
  return { att, ctx };
}

/** Đặt làm ảnh bìa: sortOrder = nhỏ nhất − 1. */
export async function setCoverPhoto(user: SessionUser, attachmentId: string): Promise<void> {
  const { att, ctx } = await managedPhoto(user, attachmentId);
  const db = await getDb();
  const [r] = await db.select({ m: min(attachments.sortOrder) }).from(attachments)
    .where(and(eq(attachments.entityType, ctx.entity), eq(attachments.entityId, ctx.id)));
  const lowest = r?.m === null || r?.m === undefined ? 0 : Number(r.m);
  if (att.sortOrder <= lowest) {
    // Đã nhỏ nhất — nếu trùng với ảnh khác thì vẫn hạ xuống để chắc chắn là bìa
    const [dup] = await db.select({ n: count() }).from(attachments)
      .where(and(eq(attachments.entityType, ctx.entity), eq(attachments.entityId, ctx.id), eq(attachments.sortOrder, att.sortOrder)));
    if (Number(dup?.n ?? 0) <= 1) return;
  }
  await db.update(attachments).set({ sortOrder: lowest - 1 }).where(eq(attachments.id, att.id));
  await writeAudit({ userId: user.id, action: "photo.cover", entityType: ctx.entity, entityId: ctx.id, buildingId: ctx.buildingId, data: { attachmentId: att.id } });
}

/** Xóa ảnh (ảnh là dữ liệu phi tiền tệ → xóa thật bản ghi, có ghi audit). */
export async function deletePhoto(user: SessionUser, attachmentId: string): Promise<void> {
  const { att, ctx } = await managedPhoto(user, attachmentId);
  const db = await getDb();
  await db.delete(attachments).where(eq(attachments.id, att.id));
  await writeAudit({
    userId: user.id, action: "photo.delete", entityType: ctx.entity, entityId: ctx.id, buildingId: ctx.buildingId,
    data: { attachmentId: att.id, fileName: att.fileName, storage: att.storage, driveFileId: att.driveFileId },
  });
}

/* ============================== Ảnh qua link công khai /s/[token] ============================== */

/**
 * Trả metadata ảnh nếu: token hợp lệ, chưa hết hạn, và ảnh thuộc 1 PHÒNG trong bộ sưu tập
 * hoặc thuộc TÒA của 1 phòng trong bộ sưu tập. Ngược lại null (route trả 404, không lộ gì khác).
 */
export async function resolvePublicPhoto(token: string, attachmentId: string, now = new Date()): Promise<AttachmentMeta | null> {
  if (!isShareToken(token) || !isUuid(attachmentId)) return null;
  const db = await getDb();
  const [c] = await db.select({ id: shareCollections.id }).from(shareCollections)
    .where(and(eq(shareCollections.token, token), gt(shareCollections.expiresAt, now))).limit(1);
  if (!c) return null;
  const [att] = await db.select(attachmentMeta).from(attachments).where(eq(attachments.id, attachmentId)).limit(1);
  if (!att || !isPhotoEntity(att.entityType)) return null;
  const items = await db.select({ roomId: rooms.id, buildingId: rooms.buildingId })
    .from(shareItems).innerJoin(rooms, eq(rooms.id, shareItems.roomId))
    .where(and(eq(shareItems.collectionId, c.id), eq(shareItems.itemType, "room")));
  const ok = att.entityType === "room"
    ? items.some((i) => i.roomId === att.entityId)
    : items.some((i) => i.buildingId === att.entityId);
  return ok ? att : null;
}

/** Dùng cho public-api: id phòng/tòa thuộc phạm vi đã lọc sẵn. */
export async function photoMetaFor(entity: PhotoEntity, ids: string[]): Promise<AttachmentMeta[]> {
  const valid = ids.filter(isUuid);
  if (valid.length === 0) return [];
  const db = await getDb();
  return db.select(attachmentMeta).from(attachments)
    .where(and(eq(attachments.entityType, entity), inArray(attachments.entityId, valid)));
}
