import "server-only";
import { BusinessError } from "@/core/errors";
import { looksLikeLoginPage, parseEmbeddedFolderHtml, type DriveFile } from "./logic";

/**
 * Liệt kê file trong 1 thư mục Google Drive CÔNG KHAI ("Bất kỳ ai có đường liên kết").
 *  - Có env GOOGLE_API_KEY → Drive API v3 files.list (chính xác, có mimeType).
 *  - Không có → tải trang embeddedfolderview và parse HTML (không cần khóa).
 * Timeout 15s. Lỗi → BusinessError tiếng Việt.
 */
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
export type DriveDeps = { fetch?: FetchLike; apiKey?: string | null; timeoutMs?: number };

export const DRIVE_TIMEOUT_MS = 15_000;
const NOT_SHARED = "Thư mục Drive chưa được chia sẻ công khai. Mở Drive → Chia sẻ → “Bất kỳ ai có đường liên kết” (Người xem) rồi thử lại.";
const NETWORK = "Không kết nối được Google Drive (mạng chậm hoặc bị chặn). Vui lòng thử lại sau.";

async function get(url: string, deps: DriveDeps): Promise<Response> {
  const f = deps.fetch ?? fetch;
  try {
    return await f(url, {
      signal: AbortSignal.timeout(deps.timeoutMs ?? DRIVE_TIMEOUT_MS),
      headers: { "accept-language": "vi,en;q=0.8", "user-agent": "Mozilla/5.0 (compatible; RentalHub)" },
      cache: "no-store",
    });
  } catch {
    throw new BusinessError(NETWORK);
  }
}

export async function listDriveFolder(folderId: string, deps: DriveDeps = {}): Promise<DriveFile[]> {
  const apiKey = deps.apiKey === undefined ? process.env.GOOGLE_API_KEY?.trim() || null : deps.apiKey;
  return apiKey ? listViaApi(folderId, apiKey, deps) : listViaEmbed(folderId, deps);
}

async function listViaApi(folderId: string, apiKey: string, deps: DriveDeps): Promise<DriveFile[]> {
  const out: DriveFile[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 5; page++) {
    const q = `'${folderId}' in parents and mimeType contains 'image/' and trashed=false`;
    const params = new URLSearchParams({
      q, key: apiKey, pageSize: "200", fields: "nextPageToken,files(id,name,mimeType)", orderBy: "name",
      supportsAllDrives: "true", includeItemsFromAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const res = await get(`https://www.googleapis.com/drive/v3/files?${params}`, deps);
    if (res.status === 404 || res.status === 403) throw new BusinessError(NOT_SHARED);
    if (!res.ok) throw new BusinessError(res.status === 400 ? "Link thư mục Drive không hợp lệ." : NETWORK);
    const json = (await res.json()) as { files?: DriveFile[]; nextPageToken?: string };
    out.push(...(json.files ?? []).filter((f) => f && typeof f.id === "string"));
    pageToken = json.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

async function listViaEmbed(folderId: string, deps: DriveDeps): Promise<DriveFile[]> {
  const res = await get(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}`, deps);
  if (res.status === 404 || res.status === 401 || res.status === 403) throw new BusinessError(NOT_SHARED);
  if (!res.ok) throw new BusinessError(NETWORK);
  if (/accounts\.google\.com/.test(res.url || "")) throw new BusinessError(NOT_SHARED);
  const html = await res.text();
  if (looksLikeLoginPage(html)) throw new BusinessError(NOT_SHARED);
  return parseEmbeddedFolderHtml(html);
}
