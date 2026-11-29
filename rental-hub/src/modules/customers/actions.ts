"use server";
/**
 * Server Actions — lớp mỏng: đăng nhập → parse/validate → gọi service (đã tự kiểm tra quyền + phạm vi) → revalidate.
 * redirect() luôn nằm NGOÀI try/catch.
 */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/core/auth/session";
import { formToObject, toActionError, type ActionResult } from "@/core/action";
import { BusinessError } from "@/core/errors";
import { uniqueViolation } from "./logic";
import {
  addMemberSchema, checkoutSchema, createContractSchema, extendSchema, noticeSchema, occupantsSchema,
  removeMemberSchema, tempResidenceSchema, tenantSchema, updateServicesSchema, uuidSchema,
} from "./schemas";
import {
  FieldBusinessError, addContractMember, cancelNotice, checkoutContract, createContract, createTenant, extendContract,
  giveNotice, removeContractMember, setContractOccupants, setTempResidence, updateContractServices, updateTenant,
} from "./service";

function fail(e: unknown): ActionResult {
  if (e instanceof FieldBusinessError) return { ok: false, error: e.message, fieldErrors: e.fieldErrors };
  const constraint = uniqueViolation(e);
  if (constraint === "contracts_one_active_per_room_uq") {
    return { ok: false, error: "Phòng này đã có hợp đồng hiệu lực. Mỗi phòng chỉ có 1 hợp đồng hiệu lực." };
  }
  if (constraint === "contract_members_uq") return { ok: false, error: "Người này đã có trong hợp đồng." };
  if (constraint !== null) return { ok: false, error: "Dữ liệu bị trùng, vui lòng kiểm tra lại." };
  return toActionError(e);
}

function payload(fd: FormData): unknown {
  const raw = fd.get("payload");
  if (typeof raw !== "string") throw new BusinessError("Thiếu dữ liệu biểu mẫu.");
  try {
    return JSON.parse(raw);
  } catch {
    throw new BusinessError("Dữ liệu biểu mẫu không hợp lệ.");
  }
}

const done = (message: string): ActionResult => {
  revalidatePath("/", "layout");
  return { ok: true, message };
};

/* ============================== Khách thuê ============================== */

export async function createTenantAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    id = await createTenant(user, tenantSchema.parse(formToObject(fd)));
  } catch (e) { return fail(e); }
  revalidatePath("/", "layout");
  redirect(`/tenants/${id}`);
}

export async function updateTenantAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    id = uuidSchema.parse(fd.get("id"));
    await updateTenant(user, id, tenantSchema.parse(formToObject(fd)));
  } catch (e) { return fail(e); }
  revalidatePath("/", "layout");
  redirect(`/tenants/${id}`);
}

export async function setTempResidenceAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await setTempResidence(user, tempResidenceSchema.parse(formToObject(fd)));
  } catch (e) { return fail(e); }
  return done("Đã cập nhật trạng thái tạm trú.");
}

/* ============================== Hợp đồng ============================== */

export async function createContractAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    ({ id } = await createContract(user, createContractSchema.parse(payload(fd))));
  } catch (e) { return fail(e); }
  revalidatePath("/", "layout");
  redirect(`/contracts/${id}?created=1`);
}

export async function giveNoticeAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await giveNotice(user, noticeSchema.parse(formToObject(fd)));
  } catch (e) { return fail(e); }
  return done("Đã ghi nhận khách báo trả phòng.");
}

export async function cancelNoticeAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await cancelNotice(user, uuidSchema.parse(fd.get("contractId")));
  } catch (e) { return fail(e); }
  return done("Đã hủy báo trả phòng.");
}

export async function extendContractAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await extendContract(user, extendSchema.parse(formToObject(fd)));
  } catch (e) { return fail(e); }
  return done("Đã gia hạn hợp đồng.");
}

export async function updateServicesAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await updateContractServices(user, updateServicesSchema.parse(payload(fd)));
  } catch (e) { return fail(e); }
  return done("Đã cập nhật dịch vụ — áp dụng cho các hóa đơn lập sau.");
}

export async function addMemberAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await addContractMember(user, addMemberSchema.parse(payload(fd)));
  } catch (e) { return fail(e); }
  return done("Đã thêm người ở.");
}

export async function removeMemberAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await removeContractMember(user, removeMemberSchema.parse(formToObject(fd)));
  } catch (e) { return fail(e); }
  return done("Đã bớt người ở.");
}

export async function setOccupantsAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await setContractOccupants(user, occupantsSchema.parse(formToObject(fd)));
  } catch (e) { return fail(e); }
  return done("Đã cập nhật số người ở.");
}

export async function checkoutAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    const input = checkoutSchema.parse(payload(fd));
    if (fd.get("confirm") !== "on") throw new FieldBusinessError("Vui lòng xác nhận quyết toán.", { confirm: "Cần xác nhận" });
    await checkoutContract(user, input);
    id = input.contractId;
  } catch (e) { return fail(e); }
  revalidatePath("/", "layout");
  redirect(`/contracts/${id}?ended=1`);
}
