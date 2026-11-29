import "server-only";
/**
 * API ẢNH dùng chung cho module khác (sales, trang công khai...).
 * HỢP ĐỒNG — giữ nguyên chữ ký:
 *  - coverPhotos(entityType, ids): Map<id, url ảnh bìa>  (KHÔNG kiểm tra quyền — gọi sau khi đã lọc phạm vi)
 *  - listPhotos(entityType, id): { id, url, thumbUrl, caption }[] theo sortOrder (KHÔNG kiểm tra quyền)
 *  - publicPhotoUrl(token, attachmentId): url xem ảnh qua link gửi khách (route kiểm tra token)
 * url: db/disk → /api/files/<id> (cần đăng nhập) · drive → lh3.googleusercontent.com (công khai) · blob → URL Blob.
 * Trang công khai /s/[token] PHẢI dùng publicPhotoUrl(token, id) thay cho url (vì /api/files cần đăng nhập).
 */
import { comparePhotos, pickCover, type PhotoEntity as Entity } from "./logic";
import { photoMetaFor } from "./service";
import { photoUrls } from "./urls";

export type PhotoEntity = Entity;
export type Photo = { id: string; url: string; thumbUrl: string; caption: string | null };

/** 1 truy vấn cho nhiều id: ảnh bìa = sortOrder nhỏ nhất rồi createdAt sớm nhất. */
export async function coverPhotos(entityType: PhotoEntity, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  const rows = await photoMetaFor(entityType, [...new Set(ids)]);
  const byEntity = new Map<string, typeof rows>();
  for (const r of rows) byEntity.set(r.entityId, [...(byEntity.get(r.entityId) ?? []), r]);
  for (const [id, list] of byEntity) {
    const c = pickCover(list);
    if (c) out.set(id, photoUrls(c).url);
  }
  return out;
}

export async function listPhotos(entityType: PhotoEntity, id: string): Promise<Photo[]> {
  const rows = await photoMetaFor(entityType, [id]);
  return rows.sort(comparePhotos).map((r) => ({ id: r.id, ...photoUrls(r), caption: r.caption }));
}

export function publicPhotoUrl(token: string, attachmentId: string) {
  return `/s/${token}/photo/${attachmentId}`;
}
