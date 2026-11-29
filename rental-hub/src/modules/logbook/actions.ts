"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/core/auth/session";
import { formToObject, toActionError, type ActionResult } from "@/core/action";
import { addLogPhotos, createLogEntry, reopenLogEntry, resolveLogEntry, startLogEntry } from "./service";

/** Lấy các file ảnh thật (bỏ ô file trống trình duyệt gửi kèm). */
function photosOf(fd: FormData): File[] {
  return fd.getAll("photos").filter((v): v is File => typeof v !== "string" && v.size > 0);
}

export async function createLogEntryAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    id = await createLogEntry(user, formToObject(fd), photosOf(fd));
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/", "layout");
  redirect(`/logbook/${id}`);
}

export async function startLogEntryAction(id: string, _prev: ActionResult, _fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await startLogEntry(user, id);
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã chuyển sang Đang xử lý." };
}

export async function resolveLogEntryAction(id: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await resolveLogEntry(user, id, formToObject(fd), photosOf(fd));
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã hoàn tất xử lý." };
}

export async function reopenLogEntryAction(id: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await reopenLogEntry(user, id, formToObject(fd));
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã mở lại nhật ký." };
}

export async function addLogPhotosAction(id: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let n: number;
  try {
    n = await addLogPhotos(user, id, photosOf(fd));
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: `Đã thêm ${n} ảnh.` };
}
