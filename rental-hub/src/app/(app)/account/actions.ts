"use server";
import { and, eq, ne } from "drizzle-orm";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { getDb } from "@/db";
import { sessions, users } from "@/db/schema/core";
import { requireUser, SESSION_COOKIE } from "@/core/auth/session";
import { hashPassword, verifyPassword } from "@/core/auth/password";
import { writeAudit } from "@/core/audit";
import { toActionError, type ActionResult } from "@/core/action";
import { BusinessError } from "@/core/errors";

const schema = z.object({
  current: z.string().min(1, "Nhập mật khẩu hiện tại"),
  next: z.string().min(8, "Mật khẩu mới tối thiểu 8 ký tự"),
  confirm: z.string(),
}).refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Mật khẩu nhập lại không khớp" });

/** Đổi mật khẩu của chính mình + đăng xuất các thiết bị khác. */
export async function changeMyPasswordAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const input = schema.parse({ current: fd.get("current"), next: fd.get("next"), confirm: fd.get("confirm") });
    const db = await getDb();
    const [u] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
    if (!u || !(await verifyPassword(input.current, u.passwordHash))) throw new BusinessError("Mật khẩu hiện tại không đúng.");
    if (input.current === input.next) throw new BusinessError("Mật khẩu mới phải khác mật khẩu hiện tại.");
    await db.update(users).set({ passwordHash: await hashPassword(input.next) }).where(eq(users.id, user.id));
    const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
    const currentHash = createHash("sha256").update(token).digest("hex");
    await db.delete(sessions).where(and(eq(sessions.userId, user.id), ne(sessions.token, currentHash)));
    await writeAudit({ userId: user.id, action: "user.change_own_password", entityType: "user", entityId: user.id });
    return { ok: true, message: "Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất." };
  } catch (e) {
    return toActionError(e);
  }
}
