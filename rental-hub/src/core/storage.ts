import "server-only";
import path from "node:path";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { attachments } from "@/db/schema/core";
import { BusinessError } from "@/core/errors";

/**
 * LƯU FILE ĐÍNH KÈM (ảnh hiện trường, ảnh đồng hồ, chứng từ).
 * Hiện lưu ở ổ đĩa: data/uploads. Lên production: thay phần ghi/đọc bằng object storage (Supabase Storage/S3),
 * giữ nguyên API saveAttachment/getAttachmentFile.
 */
const ROOT = () =>
  process.env.UPLOAD_DIR ??
  // Vercel: ổ đĩa chỉ đọc, chỉ /tmp ghi được (ảnh KHÔNG bền vững — production cần object storage)
  (process.env.VERCEL ? "/tmp/rentalhub-uploads" : path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "uploads"));
const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "application/pdf": "pdf",
};

export async function saveAttachment(input: {
  file: File;
  entityType: string;
  entityId: string;
  buildingId: string;
  userId: string;
}) {
  const { file } = input;
  if (!file || file.size === 0) throw new BusinessError("File rỗng.");
  if (file.size > MAX_BYTES) throw new BusinessError("File vượt quá 8MB.");
  const ext = ALLOWED[file.type];
  if (!ext) throw new BusinessError("Chỉ nhận ảnh JPG/PNG/WEBP/HEIC hoặc PDF.");
  const now = new Date();
  const rel = path.join(String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, "0"), `${randomUUID()}.${ext}`);
  const abs = path.join(/*turbopackIgnore: true*/ ROOT(), rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, Buffer.from(await file.arrayBuffer()));
  const db = await getDb();
  const [row] = await db.insert(attachments).values({
    entityType: input.entityType,
    entityId: input.entityId,
    buildingId: input.buildingId,
    fileName: file.name.slice(0, 200),
    storagePath: rel,
    mimeType: file.type,
    sizeBytes: file.size,
    uploadedBy: input.userId,
  }).returning();
  return row;
}

export async function listAttachments(entityType: string, entityId: string) {
  const db = await getDb();
  const rows = await db.select().from(attachments).where(eq(attachments.entityId, entityId));
  return rows.filter((r) => r.entityType === entityType);
}

/** Đọc file (đã kiểm tra quyền ở route). */
export async function readAttachmentFile(storagePath: string) {
  const abs = path.resolve(/*turbopackIgnore: true*/ ROOT(), storagePath);
  if (!abs.startsWith(path.resolve(/*turbopackIgnore: true*/ ROOT()))) throw new BusinessError("Đường dẫn không hợp lệ.");
  return fs.readFile(abs);
}

/** URL để hiển thị file đính kèm (đi qua route có kiểm tra quyền). */
export const attachmentUrl = (id: string) => `/api/files/${id}`;
