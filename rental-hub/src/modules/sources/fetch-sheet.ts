/**
 * Tải Google Sheet dạng CSV ở phía server. Chỉ chạy được khi sheet mở "Bất kỳ ai có đường liên kết".
 * Giới hạn: 5MB, 15 giây. URL luôn được dựng lại từ id sheet (host cố định docs.google.com) → không SSRF.
 */
import "server-only";
import { BusinessError } from "@/core/errors";
import { parseGoogleSheetUrl } from "./parse-input";

export const SHEET_MAX_BYTES = 5 * 1024 * 1024;
export const SHEET_TIMEOUT_MS = 15_000;

const PASTE_HINT = "Cách nhanh hơn: mở sheet, chọn vùng dữ liệu (Ctrl+A), Ctrl+C rồi dán vào ô \"Dán từ Google Sheet/Excel\".";

export async function fetchGoogleSheetCsv(
  link: string,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number; maxBytes?: number } = {},
): Promise<{ text: string; exportUrl: string }> {
  const parsed = parseGoogleSheetUrl(link);
  if (!parsed) throw new BusinessError("Link không phải Google Sheet (dạng https://docs.google.com/spreadsheets/d/...).");
  const doFetch = opts.fetchImpl ?? fetch;
  const maxBytes = opts.maxBytes ?? SHEET_MAX_BYTES;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? SHEET_TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await doFetch(parsed.exportUrl, { signal: ctrl.signal, redirect: "follow", headers: { Accept: "text/csv,text/plain;q=0.9" }, cache: "no-store" });
    } catch (e) {
      if ((e as Error)?.name === "AbortError") throw new BusinessError(`Google Sheet phản hồi quá chậm (> ${Math.round((opts.timeoutMs ?? SHEET_TIMEOUT_MS) / 1000)} giây). ${PASTE_HINT}`);
      throw new BusinessError(`Không kết nối được Google Sheet. ${PASTE_HINT}`);
    }
    const type = res.headers.get("content-type") ?? "";
    const finalHost = (() => { try { return new URL(res.url || parsed.exportUrl).hostname; } catch { return ""; } })();
    if (res.status === 404) throw new BusinessError(`Không tìm thấy sheet (link sai hoặc tab đã bị xóa). ${PASTE_HINT}`);
    if (res.status === 401 || res.status === 403 || /html/i.test(type) || (finalHost && !finalHost.endsWith("google.com") && !finalHost.endsWith("googleusercontent.com")) || finalHost === "accounts.google.com") {
      throw new BusinessError(`Sheet chưa mở quyền xem công khai. Trong Google Sheet bấm Chia sẻ → "Bất kỳ ai có đường liên kết" → Người xem, rồi thử lại. ${PASTE_HINT}`);
    }
    if (!res.ok) throw new BusinessError(`Google Sheet trả lỗi ${res.status}. ${PASTE_HINT}`);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > maxBytes) throw new BusinessError("Sheet quá lớn (> 5MB). Hãy lọc bớt hoặc nhập từng tab.");
    const reader = res.body?.getReader();
    if (!reader) return { text: await res.text(), exportUrl: parsed.exportUrl };
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new BusinessError("Sheet quá lớn (> 5MB). Hãy lọc bớt hoặc nhập từng tab.");
      }
      chunks.push(value);
    }
    const buf = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
    return { text: new TextDecoder("utf-8").decode(buf).replace(/^﻿/, ""), exportUrl: parsed.exportUrl };
  } finally {
    clearTimeout(timer);
  }
}
