import "server-only";
import { and, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { getDb, type DB } from "@/db";
import { buildings, investors, sessions, userScopes, users, type Role } from "@/db/schema/core";
import { assertCan, type SessionUser } from "@/core/auth/session";
import { hashPassword } from "@/core/auth/password";
import { accessibleBuildingIds } from "@/core/scope";
import { writeAudit } from "@/core/audit";
import { BusinessError, ForbiddenError, NotFoundError } from "@/core/errors";
import {
  canManageTarget, createUserSchema, generatePassword, grantError, investorSchema, isUuid, normalizeScope,
  sameSet, updateUserSchema, type ScopeIds,
} from "./logic";
import { canAccessInvestor } from "./queries";

/**
 * NGHIỆP VỤ module Quản trị — mỗi hàm nhận (người thao tác, input thô), tự kiểm quyền + validate,
 * nên gọi trực tiếp được trong test và an toàn kể cả khi bị gọi ngoài UI.
 * Mật khẩu: chỉ lưu bcrypt hash, KHÔNG BAO GIỜ ghi vào audit.
 */

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

const EMAIL_TAKEN = "Email này đã được dùng cho tài khoản khác.";
const CODE_TAKEN = "Mã chủ đầu tư đã tồn tại.";

/** Lỗi unique của Postgres (kể cả khi drizzle bọc trong cause) → BusinessError thân thiện. */
function isUniqueViolation(e: unknown): boolean {
  for (let cur: unknown = e, i = 0; cur && typeof cur === "object" && i < 4; cur = (cur as { cause?: unknown }).cause, i++) {
    if ((cur as { code?: string }).code === "23505") return true;
  }
  return false;
}

// ───────────────────────── Phạm vi ─────────────────────────

type ResolvedScope = ScopeIds & { investorCodes: string[]; buildingCodes: string[] };

/** Kiểm tra CĐT/tòa tồn tại & đang hoạt động, chuẩn hóa (bỏ tòa đã nằm trong CĐT được chọn). */
async function resolveScope(db: DB | Tx, role: Role, raw: ScopeIds): Promise<ResolvedScope> {
  if (role === "admin") return { investorIds: [], buildingIds: [], investorCodes: [], buildingCodes: [] };
  const invRows = raw.investorIds.length
    ? await db.select({ id: investors.id, code: investors.code }).from(investors)
      .where(and(inArray(investors.id, raw.investorIds), isNull(investors.archivedAt)))
    : [];
  if (invRows.length !== raw.investorIds.length) throw new BusinessError("Chủ đầu tư được chọn không tồn tại hoặc đã lưu trữ.");
  const bRows = raw.buildingIds.length
    ? await db.select({ id: buildings.id, code: buildings.code, investorId: buildings.investorId }).from(buildings)
      .where(and(inArray(buildings.id, raw.buildingIds), isNull(buildings.archivedAt)))
    : [];
  if (bRows.length !== raw.buildingIds.length) throw new BusinessError("Tòa nhà được chọn không tồn tại hoặc đã lưu trữ.");
  const norm = normalizeScope(role, raw, new Map(bRows.map((b) => [b.id, b.investorId])));
  const invCode = new Map(invRows.map((r) => [r.id, r.code]));
  const bCode = new Map(bRows.map((r) => [r.id, r.code]));
  return {
    ...norm,
    investorCodes: norm.investorIds.map((id) => invCode.get(id) ?? id).sort(),
    buildingCodes: norm.buildingIds.map((id) => bCode.get(id) ?? id).sort(),
  };
}

async function currentScope(db: DB | Tx, userId: string): Promise<ScopeIds & { investorCodes: string[]; buildingCodes: string[] }> {
  const rows = await db
    .select({ investorId: userScopes.investorId, buildingId: userScopes.buildingId, iCode: investors.code, bCode: buildings.code })
    .from(userScopes)
    .leftJoin(investors, eq(investors.id, userScopes.investorId))
    .leftJoin(buildings, eq(buildings.id, userScopes.buildingId))
    .where(eq(userScopes.userId, userId));
  return {
    investorIds: rows.flatMap((r) => (r.investorId ? [r.investorId] : [])),
    buildingIds: rows.flatMap((r) => (r.buildingId ? [r.buildingId] : [])),
    investorCodes: rows.flatMap((r) => (r.investorId ? [r.iCode ?? r.investorId] : [])).sort(),
    buildingCodes: rows.flatMap((r) => (r.buildingId ? [r.bCode ?? r.buildingId] : [])).sort(),
  };
}

async function writeScopes(tx: Tx, userId: string, scope: ScopeIds) {
  const rows = [
    ...scope.investorIds.map((investorId) => ({ userId, investorId })),
    ...scope.buildingIds.map((buildingId) => ({ userId, buildingId })),
  ];
  if (rows.length) await tx.insert(userScopes).values(rows);
}

const actorBuildings = async (actor: SessionUser) => (actor.role === "admin" ? "all" as const : await accessibleBuildingIds(actor));

/** Chống leo thang quyền: người thao tác chỉ cấp được vai trò/phạm vi không vượt quá của mình. */
async function assertCanGrant(actor: SessionUser, role: Role, scope: ScopeIds) {
  const err = grantError(actor, await actorBuildings(actor), { role, ...scope });
  if (err) throw new ForbiddenError(err);
}

/** Tải tài khoản đích + kiểm tra người thao tác được quản lý nó (ngoài phạm vi → như không tồn tại). */
async function loadTarget(db: DB, actor: SessionUser, userId: string) {
  if (!isUuid(userId)) throw new NotFoundError("Không tìm thấy tài khoản.");
  const [u] = await db
    .select({ id: users.id, name: users.name, email: users.email, phone: users.phone, role: users.role, active: users.active })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!u) throw new NotFoundError("Không tìm thấy tài khoản.");
  const scope = await currentScope(db, userId);
  if (!canManageTarget(actor, await actorBuildings(actor), { ...u, ...scope })) throw new NotFoundError("Không tìm thấy tài khoản.");
  return { ...u, scope };
}

// ───────────────────────── Người dùng ─────────────────────────

export async function createUser(actor: SessionUser, raw: unknown): Promise<{ id: string; generatedPassword: string | null }> {
  assertCan(actor, "user.manage");
  const input = createUserSchema.parse(raw);
  const db = await getDb();
  const scope = await resolveScope(db, input.role, input);
  await assertCanGrant(actor, input.role, scope);

  const [dup] = await db.select({ id: users.id }).from(users).where(eq(sql`lower(${users.email})`, input.email)).limit(1);
  if (dup) throw new BusinessError(EMAIL_TAKEN);

  const plain = input.passwordMode === "generate" ? generatePassword() : input.password!;
  const passwordHash = await hashPassword(plain);
  try {
    const id = await db.transaction(async (tx) => {
      const [u] = await tx
        .insert(users)
        // Tài khoản được CẤP: mật khẩu tạm → bắt buộc đổi ở lần đăng nhập đầu
        .values({ email: input.email, name: input.name, phone: input.phone, role: input.role, passwordHash, active: true, mustChangePassword: true })
        .returning({ id: users.id });
      await writeScopes(tx, u.id, scope);
      await writeAudit({
        userId: actor.id, action: "user.create", entityType: "user", entityId: u.id,
        data: {
          email: input.email, name: input.name, role: input.role,
          scope: { investors: scope.investorCodes, buildings: scope.buildingCodes },
          password: input.passwordMode === "generate" ? "tự sinh" : "tự đặt",
          mustChangePassword: true,
        },
      }, tx);
      return u.id;
    });
    return { id, generatedPassword: input.passwordMode === "generate" ? plain : null };
  } catch (e) {
    if (isUniqueViolation(e)) throw new BusinessError(EMAIL_TAKEN);
    throw e;
  }
}

export async function updateUser(
  actor: SessionUser, userId: string, raw: unknown,
): Promise<{ changed: boolean; revokedSessions: number }> {
  assertCan(actor, "user.manage");
  const db = await getDb();
  const target = await loadTarget(db, actor, userId);
  const input = updateUserSchema.parse(raw);
  const self = actor.id === target.id;

  if (self && input.role !== target.role) throw new BusinessError("Bạn không thể tự thay đổi vai trò của chính mình.");
  if (self && !input.active) throw new BusinessError("Bạn không thể tự khóa tài khoản của chính mình.");

  const scope = await resolveScope(db, input.role, input);
  const scopeChanged = !sameSet(scope.investorIds, target.scope.investorIds) || !sameSet(scope.buildingIds, target.scope.buildingIds);
  if (self && scopeChanged && actor.role !== "admin") throw new BusinessError("Bạn không thể tự thay đổi phạm vi của chính mình.");
  if (input.role !== target.role || scopeChanged) await assertCanGrant(actor, input.role, scope);

  const profileDiff: Record<string, { from: string | null; to: string | null }> = {};
  if (input.name !== target.name) profileDiff.name = { from: target.name, to: input.name };
  if ((input.phone ?? null) !== (target.phone ?? null)) profileDiff.phone = { from: target.phone, to: input.phone };
  const roleChanged = input.role !== target.role;
  const activeChanged = input.active !== target.active;
  if (!Object.keys(profileDiff).length && !roleChanged && !scopeChanged && !activeChanged) {
    return { changed: false, revokedSessions: 0 };
  }

  const base = { userId: actor.id, entityType: "user", entityId: target.id } as const;
  return db.transaction(async (tx) => {
    await tx.update(users).set({ name: input.name, phone: input.phone, role: input.role, active: input.active }).where(eq(users.id, target.id));
    if (Object.keys(profileDiff).length) {
      await writeAudit({ ...base, action: "user.update", data: profileDiff }, tx);
    }
    if (roleChanged) {
      await writeAudit({ ...base, action: "user.role_change", data: { email: target.email, from: target.role, to: input.role } }, tx);
    }
    if (scopeChanged) {
      await tx.delete(userScopes).where(eq(userScopes.userId, target.id));
      await writeScopes(tx, target.id, scope);
      await writeAudit({
        ...base, action: "user.scope_change",
        data: {
          email: target.email,
          from: { investors: target.scope.investorCodes, buildings: target.scope.buildingCodes },
          to: { investors: scope.investorCodes, buildings: scope.buildingCodes },
        },
      }, tx);
    }
    let revokedSessions = 0;
    if (activeChanged && !input.active) {
      revokedSessions = (await tx.delete(sessions).where(eq(sessions.userId, target.id)).returning({ t: sessions.token })).length;
      await writeAudit({ ...base, action: "user.lock", data: { email: target.email, revokedSessions } }, tx);
    } else if (activeChanged) {
      await writeAudit({ ...base, action: "user.unlock", data: { email: target.email } }, tx);
    }
    return { changed: true, revokedSessions };
  });
}

/** Đặt lại mật khẩu (sinh ngẫu nhiên, trả về 1 lần) + đăng xuất mọi thiết bị của tài khoản đó. */
export async function resetUserPassword(actor: SessionUser, userId: string): Promise<{ password: string; revokedSessions: number }> {
  assertCan(actor, "user.manage");
  const db = await getDb();
  const target = await loadTarget(db, actor, userId);
  if (actor.id === target.id) throw new BusinessError("Không thể tự đặt lại mật khẩu của chính mình tại đây.");
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  const revokedSessions = await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash, mustChangePassword: true }).where(eq(users.id, target.id));
    const n = (await tx.delete(sessions).where(eq(sessions.userId, target.id)).returning({ t: sessions.token })).length;
    await writeAudit({
      userId: actor.id, action: "user.password_reset", entityType: "user", entityId: target.id,
      data: { email: target.email, revokedSessions: n, mustChangePassword: true },
    }, tx);
    return n;
  });
  return { password, revokedSessions };
}

/** Thu hồi mọi phiên đăng nhập (xóa sessions) của tài khoản. */
export async function revokeUserSessions(actor: SessionUser, userId: string): Promise<{ revokedSessions: number; self: boolean }> {
  assertCan(actor, "user.manage");
  const db = await getDb();
  const target = await loadTarget(db, actor, userId);
  const revokedSessions = await db.transaction(async (tx) => {
    const n = (await tx.delete(sessions).where(eq(sessions.userId, target.id)).returning({ t: sessions.token })).length;
    await writeAudit({
      userId: actor.id, action: "user.sessions_revoke", entityType: "user", entityId: target.id,
      data: { email: target.email, revokedSessions: n },
    }, tx);
    return n;
  });
  return { revokedSessions, self: actor.id === target.id };
}

// ───────────────────────── Chủ đầu tư ─────────────────────────

async function assertInvestorAccess(db: DB, actor: SessionUser, id: string) {
  if (!isUuid(id) || !canAccessInvestor(actor, id)) throw new NotFoundError("Không tìm thấy chủ đầu tư.");
  const [inv] = await db.select().from(investors).where(eq(investors.id, id)).limit(1);
  if (!inv) throw new NotFoundError("Không tìm thấy chủ đầu tư.");
  return inv;
}

async function assertCodeFree(db: DB, code: string, exceptId?: string) {
  const [dup] = await db
    .select({ id: investors.id })
    .from(investors)
    .where(and(eq(sql`upper(${investors.code})`, code), exceptId ? ne(investors.id, exceptId) : undefined))
    .limit(1);
  if (dup) throw new BusinessError(CODE_TAKEN);
}

export async function createInvestor(actor: SessionUser, raw: unknown): Promise<string> {
  assertCan(actor, "investor.manage");
  const input = investorSchema.parse(raw);
  const db = await getDb();
  await assertCodeFree(db, input.code);
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx.insert(investors).values(input).returning({ id: investors.id });
      await writeAudit({
        userId: actor.id, action: "investor.create", entityType: "investor", entityId: row.id,
        data: { code: input.code, name: input.name },
      }, tx);
      return row.id;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new BusinessError(CODE_TAKEN);
    throw e;
  }
}

export async function updateInvestor(actor: SessionUser, id: string, raw: unknown): Promise<{ changed: boolean }> {
  assertCan(actor, "investor.manage");
  const db = await getDb();
  const inv = await assertInvestorAccess(db, actor, id);
  const input = investorSchema.parse(raw);
  if (input.code !== inv.code) await assertCodeFree(db, input.code, id);
  const diff: Record<string, { from: string | null; to: string | null }> = {};
  for (const k of ["code", "name", "phone", "email", "note"] as const) {
    if ((input[k] ?? null) !== (inv[k] ?? null)) diff[k] = { from: inv[k] ?? null, to: input[k] ?? null };
  }
  if (!Object.keys(diff).length) return { changed: false };
  try {
    await db.transaction(async (tx) => {
      await tx.update(investors).set(input).where(eq(investors.id, id));
      await writeAudit({ userId: actor.id, action: "investor.update", entityType: "investor", entityId: id, data: diff }, tx);
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new BusinessError(CODE_TAKEN);
    throw e;
  }
  return { changed: true };
}

/** Lưu trữ CĐT — chỉ khi không còn tòa đang hoạt động. */
export async function archiveInvestor(actor: SessionUser, id: string) {
  assertCan(actor, "investor.manage");
  const db = await getDb();
  const inv = await assertInvestorAccess(db, actor, id);
  if (inv.archivedAt) throw new BusinessError("Chủ đầu tư này đã được lưu trữ.");
  const [{ n }] = await db
    .select({ n: count() })
    .from(buildings)
    .where(and(eq(buildings.investorId, id), isNull(buildings.archivedAt)));
  if (Number(n) > 0) {
    throw new BusinessError(`Còn ${n} tòa nhà đang hoạt động thuộc CĐT này. Cần lưu trữ hoặc chuyển các tòa trước khi lưu trữ CĐT.`);
  }
  await db.transaction(async (tx) => {
    await tx.update(investors).set({ archivedAt: new Date() }).where(eq(investors.id, id));
    await writeAudit({ userId: actor.id, action: "investor.archive", entityType: "investor", entityId: id, data: { code: inv.code } }, tx);
  });
}

export async function restoreInvestor(actor: SessionUser, id: string) {
  assertCan(actor, "investor.manage");
  const db = await getDb();
  const inv = await assertInvestorAccess(db, actor, id);
  if (!inv.archivedAt) throw new BusinessError("Chủ đầu tư này đang hoạt động.");
  await db.transaction(async (tx) => {
    await tx.update(investors).set({ archivedAt: null }).where(eq(investors.id, id));
    await writeAudit({ userId: actor.id, action: "investor.restore", entityType: "investor", entityId: id, data: { code: inv.code } }, tx);
  });
}
