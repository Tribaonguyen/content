"use server";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser, SESSION_COOKIE } from "@/core/auth/session";
import { changeOwnPassword } from "@/core/auth/change-password";
import { toActionError, type ActionResult } from "@/core/action";

/** Đổi mật khẩu của chính mình (tắt cờ "phải đổi mật khẩu") + đăng xuất các thiết bị khác. */
export async function changeMyPasswordAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  // getCurrentUser (không phải requireUser): người đang bị buộc đổi mật khẩu vẫn gọi được action này.
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  let forced = false;
  try {
    const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
    const currentHash = createHash("sha256").update(token).digest("hex");
    ({ wasForced: forced } = await changeOwnPassword(user.id, {
      current: fd.get("current"), next: fd.get("next"), confirm: fd.get("confirm"),
    }, currentHash));
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/", "layout");
  if (forced) redirect("/"); // lần đầu đăng nhập: đổi xong → vào trang chủ theo vai
  return { ok: true, message: "Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất." };
}
