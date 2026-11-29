import "server-only";
/**
 * API ẢNH dùng chung cho module khác (sales, trang công khai...). Agent media hiện thực.
 * HỢP ĐỒNG — giữ nguyên chữ ký:
 *  - coverPhotos(entityType, ids): Map<id, url ảnh bìa>  (KHÔNG kiểm tra quyền — gọi sau khi đã lọc phạm vi)
 *  - listPhotos(entityType, id): { id, url, thumbUrl, caption }[] theo sortOrder (KHÔNG kiểm tra quyền)
 *  - publicPhotoUrl(token, attachmentId): url xem ảnh qua link gửi khách (route kiểm tra token)
 */
export type PhotoEntity = "room" | "building";
export type Photo = { id: string; url: string; thumbUrl: string; caption: string | null };

export async function coverPhotos(_entityType: PhotoEntity, _ids: string[]): Promise<Map<string, string>> {
  return new Map();
}
export async function listPhotos(_entityType: PhotoEntity, _id: string): Promise<Photo[]> {
  return [];
}
export function publicPhotoUrl(token: string, attachmentId: string) {
  return `/s/${token}/photo/${attachmentId}`;
}
