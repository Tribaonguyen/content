"use server";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema/core";
import { verifyPassword } from "@/core/auth/password";
import { createSession, destroySession } from "@/core/auth/session";
import type { ActionResult } from "@/core/action";

const schema = z.object({
  email: z.string().trim().min(1, "Nhập email").email("Email không hợp lệ"),
  password: z.string().min(1, "Nhập mật khẩu"),
});

export async function loginAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const parsed = schema.safeParse({ email: fd.get("email"), password: fd.get("password") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" };
  const db = await getDb();
  const [u] = await db.select().from(users).where(eq(sql`lower(${users.email})`, parsed.data.email.toLowerCase())).limit(1);
  if (!u || !u.active || !(await verifyPassword(parsed.data.password, u.passwordHash))) {
    return { ok: false, error: "Email hoặc mật khẩu không đúng." };
  }
  await createSession(u.id);
  const next = String(fd.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

