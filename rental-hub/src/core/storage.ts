import "server-only";
import path from "node:path";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { attachments } from "@/db/schema/core";
import { BusinessError } from "@/core/errors";
import { validateUpload } from "@/modules/media/logic";

/**
 * LƯU FILE ĐÍNH KÈM (ảnh phòng/tòa, ảnh hiện trường, ảnh đồng hồ, chứng từ).
 * Nơi lưu (`attachments.storage`):
 *  - 'blob'  : có env BLOB_READ_WRITE_TOKEN → Vercel Blob (REST, public URL ngẫu nhiên khó đoán). Lỗi → tự lưu 'db'.
 *  - 'db'    : MẶC ĐỊNH — bytes trong cột `data` (bền vững trên Vercel, ảnh đã nén ≤ 1.5MB).
 *  - 'drive' : ảnh nhập từ Google Drive (chỉ lưu driveFileId + externalUrl, không tải bytes về).
 *  - 'disk'  : bản ghi cũ ở data/uploads (chỉ còn ĐỌC; Vercel /tmp không bền).
 * API saveAttachment / listAttachments / attachmentUrl giữ tương thích cho module khác.
 */
const ROOT = () =>
  process.env.UPLOAD_DIR ??
  (process.env.VERCEL ? "/tmp/rentalhub-uploads" : path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "uploads"));

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "application/pdf": "pdf",
};

/** Cột metadata (KHÔNG gồm `data` để khỏi kéo bytes khi liệt kê). */
export const attachmentMeta = {
  id: attachments.id,
  entityType: attachments.entityType,
  entityId: attachments.entityId,
  buildingId: attachments.buildingId,
  fileName: attachments.fileName,
  storagePath: attachments.storagePath,
  storage: attachments.storage,
  externalUrl: attachments.externalUrl,
  driveFileId: attachments.driveFileId,
  mimeType: attachments.mimeType,
  sizeBytes: attachments.sizeBytes,
  sortOrder: attachments.sortOrder,
  caption: attachments.caption,
  uploadedBy: attachments.uploadedBy,
  createdAt: attachments.createdAt,
};
export type AttachmentMeta = {
  id: string; entityType: string; entityId: string; buildingId: string; fileName: string;
  storagePath: string | null; storage: string; externalUrl: string | null; driveFileId: string | null;
  mimeType: string; sizeBytes: number; sortOrder: number; caption: string | null; uploadedBy: string | null; createdAt: Date;
};

const blobToken = () => process.env.BLOB_READ_WRITE_TOKEN?.trim() || null;

/**
 * Tải lên Vercel Blob qua REST (không dùng SDK). PUT https://blob.vercel-storage.com/<pathname>
 * TODO(lead): chưa kiểm chứng live trong sandbox — nếu lỗi sẽ tự rơi về lưu 'db'.
 */
async function putVercelBlob(pathname: string, body: Uint8Array, contentType: string, token: string): Promise<string> {
  const res = await fetch(`https://blob.vercel-storage.com/${pathname}`, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${token}`,
      "x-api-version": "7",
      "x-content-type": contentType,
      "x-add-random-suffix": "1",
      "x-cache-control-max-age": "31536000",
    },
    body: Buffer.from(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Vercel Blob ${res.status}`);
  const json = (await res.json()) as { url?: string };
  if (!json.url || !/^https:\/\//.test(json.url)) throw new Error("Vercel Blob: thiếu url");
  return json.url;
}

export async function saveAttachment(input: {
  file: File;
  entityType: string;
  entityId: string;
  buildingId: string;
  userId: string;
  sortOrder?: number;
  caption?: string | null;
}): Promise<AttachmentMeta> {
  const { file } = input;
  if (!file || file.size === 0) throw new BusinessError("File rỗng.");
  const token = blobToken();
  const err = validateUpload({ size: file.size, type: file.type, name: file.name }, { blob: !!token });
  if (err) throw new BusinessError(err);
  const bytes = new Uint8Array(await file.arrayBuffer());

  let storage: "db" | "blob" = "db";
  let externalUrl: string | null = null;
  if (token) {
    try {
      const now = new Date();
      const name = `${input.entityType}/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${randomUUID()}.${EXT[file.type]}`;
      externalUrl = await putVercelBlob(name, bytes, file.type, token);
      storage = "blob";
    } catch (e) {
      console.warn("[storage] Vercel Blob lỗi, lưu vào CSDL", e);
      if (validateUpload({ size: file.size, type: file.type, name: file.name })) throw new BusinessError("Không tải được file lên kho lưu trữ, vui lòng thử lại.");
    }
  }

  const db = await getDb();
  const [row] = await db.insert(attachments).values({
    entityType: input.entityType,
    entityId: input.entityId,
    buildingId: input.buildingId,
    fileName: (file.name || "file").slice(0, 200),
    storagePath: null,
    storage,
    data: storage === "db" ? Buffer.from(bytes) : null,
    externalUrl,
    mimeType: file.type,
    sizeBytes: file.size,
    sortOrder: input.sortOrder ?? 0,
    caption: input.caption ?? null,
    uploadedBy: input.userId,
  }).returning(attachmentMeta);
  return row;
}

export async function listAttachments(entityType: string, entityId: string): Promise<AttachmentMeta[]> {
  const db = await getDb();
  return db.select(attachmentMeta).from(attachments)
    .where(and(eq(attachments.entityType, entityType), eq(attachments.entityId, entityId)));
}

/** Đọc file trên ổ đĩa (bản ghi cũ storage='disk'; đã kiểm tra quyền ở route). */
export async function readAttachmentFile(storagePath: string) {
  if (!storagePath) throw new BusinessError("Đường dẫn không hợp lệ.");
  const abs = path.resolve(/*turbopackIgnore: true*/ ROOT(), storagePath);
  if (!abs.startsWith(path.resolve(/*turbopackIgnore: true*/ ROOT()) + path.sep)) throw new BusinessError("Đường dẫn không hợp lệ.");
  return fs.readFile(abs);
}

/** URL để hiển thị file đính kèm (đi qua route có kiểm tra quyền). */
export const attachmentUrl = (id: string) => `/api/files/${id}`;

/**
 * Dựng Response phục vụ 1 file đính kèm — GỌI SAU KHI ĐÃ KIỂM TRA QUYỀN.
 *  db   → bytes + ETag (id bất biến) + Cache-Control dài; If-None-Match khớp → 304.
 *  blob/drive → 302 tới externalUrl (chỉ https).
 *  disk → đọc ổ đĩa (bản ghi cũ); mất file → 404.
 */
export async function attachmentResponse(
  att: Pick<AttachmentMeta, "id" | "storage" | "storagePath" | "externalUrl" | "mimeType" | "fileName">,
  req: Request,
  opts: { cacheControl?: string } = {},
): Promise<Response> {
  const cacheControl = opts.cacheControl ?? "private, max-age=31536000, immutable";
  if (att.storage === "blob" || att.storage === "drive") {
    if (!att.externalUrl || !/^https:\/\//i.test(att.externalUrl)) return new Response("Not found", { status: 404 });
    return new Response(null, { status: 302, headers: { Location: att.externalUrl, "Cache-Control": "private, max-age=3600" } });
  }
  const etag = `"${att.id}"`;
  const headers: Record<string, string> = {
    "Content-Type": att.mimeType,
    "Cache-Control": cacheControl,
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(att.fileName)}`,
  };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });

  let bytes: Uint8Array | null = null;
  if (att.storage === "db") {
    const db = await getDb();
    const [row] = await db.select({ data: attachments.data }).from(attachments).where(eq(attachments.id, att.id)).limit(1);
    bytes = row?.data ? new Uint8Array(row.data) : null;
  } else {
    try {
      bytes = new Uint8Array(await readAttachmentFile(att.storagePath ?? ""));
    } catch {
      bytes = null;
    }
  }
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(bytes as BodyInit, { headers: { ...headers, "Content-Length": String(bytes.byteLength) } });
}
