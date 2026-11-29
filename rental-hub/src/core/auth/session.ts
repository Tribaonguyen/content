import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { getDb } from "@/db";
import { sessions, users, userScopes, type Role } from "@/db/schema/core";
import { roleCan, type Permission } from "@/core/permissions";
import { ForbiddenError } from "@/core/errors";

export const SESSION_COOKIE = "rh_session";
const SESSION_DAYS = 30;

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Phạm vi: CĐT và tòa được cấp. Admin = toàn quyền (bỏ qua). */
  scope: { investorIds: string[]; buildingIds: string[] };
  /** Tài khoản được cấp mật khẩu tạm → phải đổi mật khẩu trước khi dùng (layout chặn nội dung). */
  mustChangePassword?: boolean;
};

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(userId: string) {
  const db = await getDb();
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  await db.insert(sessions).values({ token: hashToken(token), userId, expiresAt });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(sessions).where(eq(sessions.token, hashToken(token)));
  }
  jar.delete(SESSION_COOKIE);
}

/** User hiện tại (cache trong 1 request). null nếu chưa đăng nhập. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, active: users.active, mustChangePassword: users.mustChangePassword })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.token, hashToken(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const u = rows[0];
  if (!u || !u.active) return null;
  const scopes = await db.select().from(userScopes).where(eq(userScopes.userId, u.id));
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    mustChangePassword: u.mustChangePassword,
    scope: {
      investorIds: scopes.flatMap((s) => (s.investorId ? [s.investorId] : [])),
      buildingIds: scopes.flatMap((s) => (s.buildingId ? [s.buildingId] : [])),
    },
  };
});

/** Trang đổi mật khẩu bắt buộc (ngoài khung app, không dùng requireUser). */
export const FORCED_PASSWORD_PATH = "/login/change-password";

/**
 * Bắt buộc đăng nhập — dùng trong page/layout/server action.
 * Tài khoản đang dùng mật khẩu tạm (mustChangePassword) bị chuyển tới trang đổi mật khẩu:
 * không page/action nào dùng requireUser chạy được cho tới khi đổi xong.
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect(FORCED_PASSWORD_PATH);
  return user;
}

export function can(user: SessionUser, permission: Permission) {
  return roleCan(user.role, permission);
}

/** Ném ForbiddenError nếu thiếu quyền. */
export function assertCan(user: SessionUser, permission: Permission) {
  if (!can(user, permission)) throw new ForbiddenError();
}

/** Dùng trong page: thiếu quyền thì chuyển về trang chủ thay vì crash. */
export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user, permission)) redirect("/?denied=1");
  return user;
}
