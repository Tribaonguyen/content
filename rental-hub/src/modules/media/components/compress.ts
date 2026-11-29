/**
 * Nén ảnh PHÍA TRÌNH DUYỆT trước khi tải lên (ảnh điện thoại 3–8MB → ~200–500KB):
 * canvas → JPEG (hoặc WebP nếu trình duyệt không xuất được JPEG), cạnh dài ≤ 1600px, chất lượng ~0.8.
 * Không giải mã được (vd HEIC trên Chrome/Android) → gửi nguyên nếu ≤ giới hạn, ngược lại báo lỗi thân thiện.
 */
import { COMPRESS_MAX_EDGE, COMPRESS_QUALITY, IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, fileExt, fitWithin, formatMB, guessMimeType } from "../logic";

export type CompressResult = { ok: true; file: File } | { ok: false; error: string };

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void } | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch { /* thử cách khác */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

export async function compressForUpload(input: File): Promise<CompressResult> {
  // Một số máy Android trả type rỗng → đoán theo đuôi
  const type = input.type || guessMimeType(input.name);
  const file = input.type ? input : new File([input], input.name, { type, lastModified: input.lastModified });
  if (!(IMAGE_MIME_TYPES as readonly string[]).includes(type) && !type.startsWith("image/")) {
    return { ok: false, error: `“${input.name}” không phải ảnh.` };
  }
  const base = input.name.replace(/\.[^.]+$/, "") || "anh";
  const decoded = await decode(file);
  if (!decoded) {
    const isHeic = type === "image/heic" || type === "image/heif" || ["heic", "heif"].includes(fileExt(input.name));
    if (file.size <= MAX_IMAGE_BYTES && (IMAGE_MIME_TYPES as readonly string[]).includes(type)) return { ok: true, file };
    return {
      ok: false,
      error: isHeic
        ? `Ảnh “${input.name}” là HEIC (iPhone) và quá lớn (${formatMB(file.size)}). Trên iPhone vào Cài đặt → Camera → Định dạng → “Tương thích nhất”, hoặc gửi ảnh qua Zalo rồi tải lại.`
        : `Không đọc được ảnh “${input.name}”. Hãy chọn ảnh JPG/PNG khác.`,
    };
  }
  try {
    const { width, height } = fitWithin(decoded.width, decoded.height, COMPRESS_MAX_EDGE);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file.size <= MAX_IMAGE_BYTES ? { ok: true, file } : { ok: false, error: `Không nén được ảnh “${input.name}”.` };
    ctx.fillStyle = "#fff"; // PNG trong suốt → nền trắng khi đổi sang JPEG
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(decoded.source, 0, 0, width, height);
    let blob = await toBlob(canvas, "image/jpeg", COMPRESS_QUALITY);
    let outType = "image/jpeg";
    if (!blob || blob.type !== "image/jpeg") {
      blob = await toBlob(canvas, "image/webp", COMPRESS_QUALITY);
      outType = "image/webp";
    }
    // Vẫn quá lớn (ảnh rất chi tiết) → giảm chất lượng thêm
    for (let q = COMPRESS_QUALITY - 0.15; blob && blob.size > MAX_IMAGE_BYTES && q >= 0.4; q -= 0.15) {
      blob = await toBlob(canvas, outType, q);
    }
    if (!blob) return file.size <= MAX_IMAGE_BYTES ? { ok: true, file } : { ok: false, error: `Không nén được ảnh “${input.name}”.` };
    // Ảnh gốc đã nhỏ hơn bản nén và hợp lệ → giữ nguyên
    if (blob.size >= file.size && file.size <= MAX_IMAGE_BYTES && (type === "image/jpeg" || type === "image/webp" || type === "image/png")) {
      return { ok: true, file };
    }
    if (blob.size > MAX_IMAGE_BYTES) return { ok: false, error: `Ảnh “${input.name}” quá lớn kể cả sau khi nén.` };
    const ext = outType === "image/webp" ? "webp" : "jpg";
    return { ok: true, file: new File([blob], `${base}.${ext}`, { type: outType, lastModified: input.lastModified }) };
  } finally {
    decoded.close();
  }
}
