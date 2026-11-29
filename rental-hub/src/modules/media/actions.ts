"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/core/auth/session";
import { toActionError, type ActionResult } from "@/core/action";
import { BusinessError } from "@/core/errors";
import { deletePhoto, importFromDrive, setCoverPhoto, syncFromDrive, uploadPhotos, type DriveImportResult } from "./service";
import type { PhotoEntity } from "./logic";

/** Server Action module ảnh — lớp mỏng, mọi kiểm tra quyền/phạm vi nằm trong service.ts. */

const entityOf = (v: FormDataEntryValue | null): PhotoEntity => {
  if (v === "room" || v === "building") return v;
  throw new BusinessError("Dữ liệu không hợp lệ.");
};
const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

function revalidate(entity: PhotoEntity, id: string) {
  revalidatePath(entity === "room" ? `/rooms/${id}` : `/buildings/${id}`);
}

function importMessage(r: DriveImportResult) {
  const parts = [r.added > 0 ? `Đã thêm ${r.added} ảnh từ Drive.` : "Không có ảnh mới."];
  if (r.skippedExisting > 0) parts.push(`${r.skippedExisting} ảnh đã có/không phải ảnh được bỏ qua.`);
  if (r.overLimit > 0) parts.push(`Còn ${r.overLimit} ảnh chưa nhập (tối đa 60 ảnh/lần) — bấm “Đồng bộ lại” để nhập tiếp.`);
  return parts.join(" ");
}

export async function uploadPhotosAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let entity: PhotoEntity, id: string, n: number;
  try {
    entity = entityOf(fd.get("entity"));
    id = str(fd.get("entityId"));
    const files = fd.getAll("photos").filter((f): f is File => typeof f !== "string");
    n = await uploadPhotos(user, entity, id, files);
  } catch (e) { return toActionError(e); }
  revalidate(entity, id);
  return { ok: true, message: `Đã thêm ${n} ảnh.` };
}

export async function importDriveAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let entity: PhotoEntity, id: string, r: DriveImportResult;
  try {
    entity = entityOf(fd.get("entity"));
    id = str(fd.get("entityId"));
    r = await importFromDrive(user, entity, id, str(fd.get("links")));
  } catch (e) { return toActionError(e); }
  revalidate(entity, id);
  return { ok: true, message: importMessage(r) };
}

export async function syncDriveAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let entity: PhotoEntity, id: string, r: DriveImportResult;
  try {
    entity = entityOf(fd.get("entity"));
    id = str(fd.get("entityId"));
    r = await syncFromDrive(user, entity, id);
  } catch (e) { return toActionError(e); }
  revalidate(entity, id);
  return { ok: true, message: importMessage(r) };
}

export async function photoCommandAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let entity: PhotoEntity, id: string;
  try {
    entity = entityOf(fd.get("entity"));
    id = str(fd.get("entityId"));
    const photoId = str(fd.get("photoId"));
    const cmd = str(fd.get("cmd"));
    if (cmd === "cover") await setCoverPhoto(user, photoId);
    else if (cmd === "delete") await deletePhoto(user, photoId);
    else throw new BusinessError("Thao tác không hợp lệ.");
  } catch (e) { return toActionError(e); }
  revalidate(entity, id);
  return { ok: true };
}
