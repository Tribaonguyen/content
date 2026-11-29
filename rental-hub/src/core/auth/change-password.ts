import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { sessions, users } from "@/db/schema/core";
import { hashPassword, verifyPassword } from "@/core/auth/password";
import { writeAudit } from "@/core/audit";
import { BusinessError } from "@/core/errors";

export const changePasswordSchema = z.object({
  current: z.string({ error: "Nhập mật khẩu hiện tại" }).min(1, "Nhập mật khẩu hiện tại"),
  next: z.string({ error: "Nhập mật khẩu mới" }).min(8, "Mật khẩu mới tối thiểu 8 ký tự").max(72, "Tối đa 72 ký tự"),
  confirm: z.string({ error: "Nhập lại mật khẩu mới" }),
}).refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Mật khẩu nhập lại không khớp" });

/**
 * Người dùng tự đổi mật khẩu: kiểm tra mật khẩu hiện tại, lưu hash mới, TẮT cờ bắt buộc đổi mật khẩu,
 * đăng xuất các phiên khác (giữ phiên `keepTokenHash`), ghi audit.
 */
export async function changeOwnPassword(userId: string, raw: unknown, keepTokenHash?: string): Promise<{ wasForced: boolean }> {
  const input = changePasswordSchema.parse(raw);
  const db = await getDb();
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u || !u.active || !(await verifyPassword(input.current, u.passwordHash))) throw new BusinessError("Mật khẩu hiện tại không đúng.");
  if (input.current === input.next) throw new BusinessError("Mật khẩu mới phải khác mật khẩu hiện tại.");
  const passwordHash = await hashPassword(input.next);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash, mustChangePassword: false }).where(eq(users.id, userId));
    await tx.delete(sessions).where(keepTokenHash ? and(eq(sessions.userId, userId), ne(sessions.token, keepTokenHash)) : eq(sessions.userId, userId));
    await writeAudit({
      userId, action: "user.change_own_password", entityType: "user", entityId: userId,
      data: u.mustChangePassword ? { firstLogin: true } : undefined,
    }, tx);
  });
  return { wasForced: u.mustChangePassword };
}
