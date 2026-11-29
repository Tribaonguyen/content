/**
 * LOGIC THUẦN của module ảnh (không phụ thuộc server/CSDL) — dùng chung cho server, client và test.
 *  - Nhận diện link Google Drive (thư mục / file) ở mọi dạng URL phổ biến.
 *  - Đọc danh sách ảnh từ HTML trang "embeddedfolderview" của Drive (khi không có GOOGLE_API_KEY).
 *  - Đoán loại ảnh theo đuôi, chọn ảnh bìa, giới hạn dung lượng.
 */

export type PhotoEntity = "room" | "building";
export const PHOTO_ENTITIES: readonly PhotoEntity[] = ["room", "building"];

/** Ảnh sau khi nén phía trình duyệt phải ≤ 1.5MB (CSDL Neon miễn phí chỉ ~0.5GB). */
export const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;
/** PDF (chứng từ) tối đa 8MB. */
export const MAX_PDF_BYTES = 8 * 1024 * 1024;
/** Khi có object storage (Vercel Blob) cho phép ảnh lớn hơn. */
export const MAX_IMAGE_BYTES_BLOB = 8 * 1024 * 1024;
/** Số ảnh tối đa mỗi lần tải lên (giới hạn body Server Action ~10MB → 6 ảnh × 1.5MB). */
export const MAX_UPLOAD_FILES = 6;
/** Số ảnh tối đa mỗi phòng/tòa. */
export const MAX_PHOTOS_PER_ENTITY = 120;
/** Số ảnh tối đa nhập từ Drive mỗi lần. */
export const DRIVE_IMPORT_LIMIT = 60;
/** Cạnh dài tối đa khi nén ảnh phía trình duyệt. */
export const COMPRESS_MAX_EDGE = 1600;
export const COMPRESS_QUALITY = 0.8;

export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"] as const;

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif",
};

/** Đuôi file (chữ thường, không dấu chấm). */
export function fileExt(name: string): string {
  const m = /\.([A-Za-z0-9]{1,6})\s*$/.exec(name ?? "");
  return m ? m[1].toLowerCase() : "";
}

/** Tên file có phải ảnh không (jpg, jpeg, png, webp, heic, heif). */
export function isImageFileName(name: string): boolean {
  return fileExt(name) in EXT_MIME;
}

/** Đoán mime type ảnh theo đuôi. Không rõ → image/jpeg (Drive vẫn trả ảnh xem trước dạng JPEG). */
export function guessMimeType(name: string): string {
  return EXT_MIME[fileExt(name)] ?? "image/jpeg";
}

/* ============================== Link Google Drive ============================== */

export type DriveLink = { kind: "folder" | "file"; id: string };

const DRIVE_ID = /^[A-Za-z0-9_-]{10,200}$/;
const DRIVE_HOSTS = new Set(["drive.google.com", "docs.google.com", "drive.usercontent.google.com"]);

/**
 * Trích id thư mục / file từ link Drive. Hỗ trợ:
 *  drive.google.com/drive/folders/<id>?usp=sharing · /drive/u/0/folders/<id> · /drive/mobile/folders/<id>
 *  /folderview?id=<id> · /embeddedfolderview?id=<id>
 *  /file/d/<id>/view · /file/u/0/d/<id> · open?id=<id> · uc?id=<id>&export=download · docs.google.com/uc?id=
 * Không phải link Drive hợp lệ → null.
 */
export function parseDriveLink(input: string): DriveLink | null {
  const raw = (input ?? "").trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (!DRIVE_HOSTS.has(url.hostname.toLowerCase())) return null;
  const path = url.pathname;
  const ok = (kind: DriveLink["kind"], id: string | null | undefined): DriveLink | null =>
    id && DRIVE_ID.test(id) ? { kind, id } : null;

  const folder = /\/folders\/([^/?#]+)/.exec(path);
  if (folder) return ok("folder", decodeURIComponent(folder[1]));
  const file = /\/file\/(?:u\/\d+\/)?d\/([^/?#]+)/.exec(path);
  if (file) return ok("file", decodeURIComponent(file[1]));
  const qid = url.searchParams.get("id");
  if (/\/(?:embedded)?folderview\/?$/.test(path)) return ok("folder", qid);
  if (/\/(?:open|uc|thumbnail|download)\/?$/.test(path)) return ok("file", qid);
  // drive.usercontent.google.com/download?id=...
  if (url.hostname === "drive.usercontent.google.com" && qid) return ok("file", qid);
  return null;
}

/** Link thư mục chuẩn từ id (lưu vào photoFolderUrl). */
export const driveFolderUrl = (folderId: string) => `https://drive.google.com/drive/folders/${folderId}`;

/** Trích tất cả link trong 1 ô nhập (mỗi dòng/khoảng trắng 1 link). */
export function parseDriveLinks(text: string): { folders: string[]; files: string[]; invalid: string[] } {
  const folders: string[] = [];
  const files: string[] = [];
  const invalid: string[] = [];
  for (const token of (text ?? "").split(/[\s,;]+/).filter(Boolean)) {
    const link = parseDriveLink(token);
    if (!link) invalid.push(token);
    else if (link.kind === "folder") { if (!folders.includes(link.id)) folders.push(link.id); }
    else if (!files.includes(link.id)) files.push(link.id);
  }
  return { folders, files, invalid };
}

/** Kiểm tra link thư mục ảnh (ô "Link thư mục ảnh Google Drive" trong form). */
export function validateFolderUrl(input: string): { ok: true; url: string } | { ok: false; error: string } {
  const link = parseDriveLink(input);
  if (!link) return { ok: false, error: "Link Google Drive không hợp lệ (dán link thư mục dạng drive.google.com/drive/folders/...)" };
  if (link.kind !== "folder") return { ok: false, error: "Đây là link 1 file — hãy dán link THƯ MỤC ảnh." };
  return { ok: true, url: driveFolderUrl(link.id) };
}

/** URL ảnh công khai của Drive (file chia sẻ "Bất kỳ ai có đường liên kết"). */
export const driveImageUrl = (fileId: string, width = 1600) => `https://lh3.googleusercontent.com/d/${fileId}=w${width}`;
export const driveThumbUrl = (fileId: string) => driveImageUrl(fileId, 400);

/* ============================== Đọc trang thư mục Drive ============================== */

export type DriveFile = { id: string; name: string; mimeType?: string };

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export function decodeHtmlEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITY[e.toLowerCase()] ?? m;
  });
}

/**
 * Parse HTML trang https://drive.google.com/embeddedfolderview?id=<folderId>.
 * Mỗi file là `<div class="flip-entry" id="entry-<FILEID>">…<div class="flip-entry-title">tên.jpg</div>…`.
 * Trả về danh sách {id, name} theo thứ tự xuất hiện, không trùng. Thư mục con cũng có entry (tên không đuôi ảnh) — lọc ở bước sau.
 */
export function parseEmbeddedFolderHtml(html: string): DriveFile[] {
  const out: DriveFile[] = [];
  const seen = new Set<string>();
  const entryRe = /<div[^>]*\bid="entry-([A-Za-z0-9_-]{10,200})"[^>]*>/g;
  const starts: { id: string; index: number }[] = [];
  for (let m = entryRe.exec(html); m; m = entryRe.exec(html)) starts.push({ id: m[1], index: m.index });
  for (let i = 0; i < starts.length; i++) {
    const { id, index } = starts[i];
    if (seen.has(id)) continue;
    const chunk = html.slice(index, starts[i + 1]?.index ?? html.length);
    const t = /class="[^"]*\bflip-entry-title\b[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(chunk);
    const name = decodeHtmlEntities((t?.[1] ?? "").replace(/<[^>]+>/g, "")).trim();
    seen.add(id);
    out.push({ id, name });
  }
  return out;
}

/** Trang Drive trả về là trang đăng nhập / yêu cầu quyền → thư mục chưa chia sẻ công khai. */
export function looksLikeLoginPage(html: string): boolean {
  return /accounts\.google\.com\/(?:ServiceLogin|v3\/signin)|<title>[^<]*(?:Sign in|Đăng nhập)/i.test(html);
}

/** Chỉ giữ file ảnh (theo mimeType nếu có, ngược lại theo đuôi), bỏ trùng. */
export function filterImageFiles(files: DriveFile[]): DriveFile[] {
  const seen = new Set<string>();
  return files.filter((f) => {
    if (seen.has(f.id)) return false;
    const isImg = f.mimeType ? f.mimeType.startsWith("image/") : isImageFileName(f.name);
    if (!isImg) return false;
    seen.add(f.id);
    return true;
  });
}

/** Bỏ file đã có (theo driveFileId), cắt theo giới hạn. */
export function planDriveImport(files: DriveFile[], existingIds: Iterable<string>, limit = DRIVE_IMPORT_LIMIT) {
  const existing = new Set(existingIds);
  const fresh = filterImageFiles(files).filter((f) => !existing.has(f.id));
  return { toAdd: fresh.slice(0, limit), skippedExisting: files.length - fresh.length, overLimit: Math.max(0, fresh.length - limit) };
}

/* ============================== Ảnh bìa & thứ tự ============================== */

type Orderable = { sortOrder: number; createdAt: Date | string };

/** So sánh thứ tự hiển thị: sortOrder nhỏ trước, rồi ảnh tải lên trước. */
export function comparePhotos(a: Orderable, b: Orderable): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
}

/** Ảnh bìa = ảnh đầu tiên theo comparePhotos. */
export function pickCover<T extends Orderable>(photos: T[]): T | null {
  let best: T | null = null;
  for (const p of photos) if (!best || comparePhotos(p, best) < 0) best = p;
  return best;
}

/** Kích thước mới khi thu nhỏ để cạnh dài ≤ maxEdge (giữ tỉ lệ, không phóng to). */
export function fitWithin(width: number, height: number, maxEdge = COMPRESS_MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Kiểm tra 1 file trước khi lưu. Trả thông báo lỗi tiếng Việt hoặc null. */
export function validateUpload(file: { size: number; type: string; name?: string }, opts: { blob?: boolean; imagesOnly?: boolean } = {}): string | null {
  const isPdf = file.type === "application/pdf";
  const isImage = (IMAGE_MIME_TYPES as readonly string[]).includes(file.type);
  if (!isImage && !(isPdf && !opts.imagesOnly)) {
    return opts.imagesOnly ? "Chỉ nhận ảnh JPG, PNG, WEBP hoặc HEIC." : "Chỉ nhận ảnh JPG/PNG/WEBP/HEIC hoặc PDF.";
  }
  if (file.size <= 0) return "File rỗng, vui lòng chọn lại.";
  const name = file.name ? `“${file.name}” ` : "";
  if (isPdf && file.size > MAX_PDF_BYTES) return `File PDF ${name}vượt quá 8MB.`;
  const maxImg = opts.blob ? MAX_IMAGE_BYTES_BLOB : MAX_IMAGE_BYTES;
  if (isImage && file.size > maxImg) return `Ảnh ${name}quá lớn (tối đa ${formatMB(maxImg)} sau khi nén). Hãy chụp lại hoặc chọn ảnh JPG.`;
  return null;
}

export const formatMB = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, "")}MB`;
