import { attachmentUrl } from "@/core/storage";
import { driveImageUrl, driveThumbUrl } from "./logic";

/** Ảnh dạng hiển thị. Drive → URL ảnh công khai của Google (không proxy); blob → URL công khai; db/disk → /api/files/<id>. */
export type PhotoView = {
  id: string; url: string; thumbUrl: string; caption: string | null;
  fileName: string; storage: string; sortOrder: number; createdAt: Date;
};

type Src = { id: string; storage: string; driveFileId: string | null; externalUrl: string | null };

export function photoUrls(a: Src): { url: string; thumbUrl: string } {
  if (a.storage === "drive" && a.driveFileId) return { url: driveImageUrl(a.driveFileId), thumbUrl: driveThumbUrl(a.driveFileId) };
  if (a.storage === "blob" && a.externalUrl && /^https:\/\//.test(a.externalUrl)) return { url: a.externalUrl, thumbUrl: a.externalUrl };
  const u = attachmentUrl(a.id);
  return { url: u, thumbUrl: u };
}

export function toPhoto(a: Src & { caption: string | null; fileName: string; sortOrder: number; createdAt: Date }): PhotoView {
  return { id: a.id, ...photoUrls(a), caption: a.caption, fileName: a.fileName, storage: a.storage, sortOrder: a.sortOrder, createdAt: a.createdAt };
}
