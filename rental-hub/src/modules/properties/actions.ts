"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { assertCan, requireUser } from "@/core/auth/session";
import { assertBuildingAccess, assertRoomAccess } from "@/core/scope";
import { formToObject, toActionError, type ActionResult } from "@/core/action";
import { pickFeatures } from "./logic";
import { buildingSchema, bulkRoomsSchema, createRoomSchema, roomSchema, roomStatusSchema } from "./schemas";
import {
  FieldError, bulkCreateRoomsService, changeRoomStatusService, createBuildingService, createRoomService,
  updateBuildingService, updateRoomService,
} from "./service";

const idSchema = z.object({ id: z.uuid({ error: "Thiếu mã định danh" }) });

/** Lỗi gắn với ô nhập hiển thị cả ở đầu form lẫn dưới ô; còn lại dùng toActionError chuẩn. */
function toError(e: unknown) {
  if (e instanceof FieldError) return { ok: false as const, error: e.message, fieldErrors: { [e.field]: e.message } };
  return toActionError(e);
}

/** Đọc form phòng: object chuỗi + đặc điểm (feature_<key>) gom vào `features`. */
function readRoomForm(fd: FormData) {
  const raw = formToObject(fd);
  return { ...raw, features: pickFeatures(raw) };
}

/* ============================== Tòa nhà ============================== */

export async function createBuildingAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    assertCan(user, "building.create");
    const input = buildingSchema.parse(formToObject(fd));
    id = await createBuildingService(user, input);
  } catch (e) {
    return toError(e);
  }
  revalidatePath("/", "layout");
  redirect(`/buildings/${id}`);
}

export async function updateBuildingAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    assertCan(user, "building.manage");
    const raw = formToObject(fd);
    id = idSchema.parse(raw).id;
    await assertBuildingAccess(user, id);
    const input = buildingSchema.parse(raw);
    await updateBuildingService(user, id, input);
  } catch (e) {
    return toError(e);
  }
  revalidatePath("/", "layout");
  redirect(`/buildings/${id}`);
}

/* ============================== Phòng ============================== */

export async function createRoomAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    assertCan(user, "room.manage");
    const raw = readRoomForm(fd);
    const { buildingId } = createRoomSchema.parse(raw);
    await assertBuildingAccess(user, buildingId);
    const input = roomSchema.parse(raw);
    id = await createRoomService(user, buildingId, input);
  } catch (e) {
    return toError(e);
  }
  revalidatePath("/", "layout");
  redirect(`/rooms/${id}`);
}

export async function updateRoomAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    assertCan(user, "room.manage");
    const raw = readRoomForm(fd);
    id = idSchema.parse(raw).id;
    await assertRoomAccess(user, id);
    const input = roomSchema.parse(raw);
    await updateRoomService(user, id, input);
  } catch (e) {
    return toError(e);
  }
  revalidatePath("/", "layout");
  redirect(`/rooms/${id}`);
}

export type BulkResult = { created: string[]; skipped: string[] };

export async function bulkCreateRoomsAction(_prev: ActionResult<BulkResult>, fd: FormData): Promise<ActionResult<BulkResult>> {
  const user = await requireUser();
  let result: BulkResult;
  try {
    assertCan(user, "room.manage");
    const input = bulkRoomsSchema.parse(formToObject(fd));
    await assertBuildingAccess(user, input.buildingId);
    result = await bulkCreateRoomsService(user, input);
  } catch (e) {
    return toError(e);
  }
  revalidatePath("/", "layout");
  const { created, skipped } = result;
  const message = created.length
    ? `Đã tạo ${created.length} phòng${skipped.length ? `, bỏ qua ${skipped.length} mã đã tồn tại` : ""}.`
    : `Không tạo phòng nào — tất cả ${skipped.length} mã đã tồn tại.`;
  return { ok: true, data: result, message };
}

export async function changeRoomStatusAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let status: "maintenance" | "vacant";
  try {
    assertCan(user, "room.manage");
    const input = roomStatusSchema.parse(formToObject(fd));
    await assertRoomAccess(user, input.roomId);
    await changeRoomStatusService(user, input);
    status = input.status;
  } catch (e) {
    return toError(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: status === "maintenance" ? "Đã khóa phòng để bảo trì." : "Đã mở khóa — phòng chuyển về Trống." };
}
