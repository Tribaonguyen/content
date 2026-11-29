"use server";
/**
 * Server Actions module Quản trị — lớp mỏng: lấy user, đọc form, gọi service (service tự kiểm quyền + validate).
 * Các action theo id được bind sẵn ở trang: action.bind(null, id) — id vẫn được service kiểm tra lại.
 */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/core/auth/session";
import { formToObject, toActionError, type ActionResult } from "@/core/action";
import {
  archiveInvestor, createInvestor, createUser, resetUserPassword, restoreInvestor, revokeUserSessions,
  updateInvestor, updateUser,
} from "./service";

const strings = (fd: FormData, key: string) => fd.getAll(key).filter((v): v is string => typeof v === "string" && v !== "");

/** Form người dùng → input thô cho service. Mật khẩu đọc NGUYÊN BẢN (không trim). */
function userInput(fd: FormData) {
  const pw = fd.get("password");
  return {
    ...formToObject(fd),
    password: typeof pw === "string" && pw !== "" ? pw : undefined,
    investorIds: strings(fd, "investorIds"),
    buildingIds: strings(fd, "buildingIds"),
  };
}

// ───────────────────────── Người dùng ─────────────────────────

export async function createUserAction(
  _prev: ActionResult<{ id: string; password: string }>, fd: FormData,
): Promise<ActionResult<{ id: string; password: string }>> {
  const user = await requireUser();
  let res: Awaited<ReturnType<typeof createUser>>;
  try {
    res = await createUser(user, userInput(fd));
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/", "layout");
  // Mật khẩu tự sinh: trả về để hiện đúng 1 lần (không lưu ở đâu khác)
  if (res.generatedPassword) {
    return { ok: true, data: { id: res.id, password: res.generatedPassword }, message: "Đã tạo tài khoản." };
  }
  redirect(`/settings/users/${res.id}?created=1`);
}

export async function updateUserAction(id: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let res: Awaited<ReturnType<typeof updateUser>>;
  try {
    res = await updateUser(user, id, userInput(fd));
  } catch (e) {
    return toActionError(e);
  }
  if (!res.changed) return { ok: true, message: "Không có thay đổi nào." };
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: res.revokedSessions > 0
      ? `Đã lưu thay đổi. Tài khoản bị khóa và đã đăng xuất khỏi ${res.revokedSessions} phiên.`
      : "Đã lưu thay đổi.",
  };
}

/** Không dùng state/form trước đó (useActionState vẫn truyền vào, bị bỏ qua). */
export async function resetPasswordAction(id: string): Promise<ActionResult<{ password: string }>> {
  const user = await requireUser();
  try {
    const { password, revokedSessions } = await resetUserPassword(user, id);
    revalidatePath(`/settings/users/${id}`);
    return {
      ok: true,
      data: { password },
      message: revokedSessions ? `Đã đặt lại mật khẩu và đăng xuất ${revokedSessions} phiên.` : "Đã đặt lại mật khẩu.",
    };
  } catch (e) {
    return toActionError(e);
  }
}

export async function revokeSessionsAction(id: string): Promise<ActionResult> {
  const user = await requireUser();
  let res: Awaited<ReturnType<typeof revokeUserSessions>>;
  try {
    res = await revokeUserSessions(user, id);
  } catch (e) {
    return toActionError(e);
  }
  if (res.self) redirect("/login");
  revalidatePath(`/settings/users/${id}`);
  return { ok: true, message: res.revokedSessions ? `Đã thu hồi ${res.revokedSessions} phiên đăng nhập.` : "Tài khoản không có phiên nào đang mở." };
}

// ───────────────────────── Chủ đầu tư ─────────────────────────

export async function createInvestorAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    id = await createInvestor(user, formToObject(fd));
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/", "layout");
  redirect(`/settings/investors/${id}`);
}

export async function updateInvestorAction(id: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const { changed } = await updateInvestor(user, id, formToObject(fd));
    if (!changed) return { ok: true, message: "Không có thay đổi nào." };
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã lưu thông tin chủ đầu tư." };
}

export async function archiveInvestorAction(id: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await archiveInvestor(user, id);
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã lưu trữ chủ đầu tư." };
}

export async function restoreInvestorAction(id: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await restoreInvestor(user, id);
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã khôi phục chủ đầu tư." };
}
