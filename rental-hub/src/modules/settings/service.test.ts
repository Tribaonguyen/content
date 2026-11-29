import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import { auditLogs, buildings, investors, sessions, userScopes, users } from "@/db/schema/core";
import { verifyPassword } from "@/core/auth/password";
import { accessibleBuildingIds } from "@/core/scope";
import { BusinessError, ForbiddenError, NotFoundError } from "@/core/errors";
import type { SessionUser } from "@/core/auth/session";
import {
  archiveInvestor, createInvestor, createUser, resetUserPassword, restoreInvestor, revokeUserSessions, updateInvestor, updateUser,
} from "./service";
import { getUserDetail, listAuditLogs, listInvestors, listUsers } from "./queries";
import { INVESTOR_ROLE_SCOPE_MSG, SCOPE_REQUIRED_MSG } from "./logic";

type DB = Awaited<ReturnType<typeof setupTestDb>>;

let db: DB;
let admin: SessionUser;
const B: Record<string, string> = {};
const I: Record<string, string> = {};

const addSession = async (userId: string, token: string) =>
  db.insert(sessions).values({ token, userId, expiresAt: new Date(Date.now() + 86_400_000) });
const sessionCount = async (userId: string) => (await db.select().from(sessions).where(eq(sessions.userId, userId))).length;
const auditFor = async (entityId: string) =>
  db.select().from(auditLogs).where(eq(auditLogs.entityId, entityId));

/** Kỳ vọng lỗi zod có field cụ thể với thông báo cụ thể. */
async function expectFieldError(p: Promise<unknown>, field: string, message?: string) {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeTruthy();
  const issues = (err as { issues?: { path: PropertyKey[]; message: string }[] }).issues ?? [];
  const hit = issues.find((i) => i.path.join(".") === field);
  expect(hit, `thiếu lỗi ở field ${field}`).toBeTruthy();
  if (message) expect(hit!.message).toBe(message);
}

beforeAll(async () => {
  db = await setupTestDb();
  admin = await userByEmail(DEMO.admin);
  for (const b of await db.select().from(buildings)) B[b.code] = b.id;
  for (const i of await db.select().from(investors)) I[i.code] = i.id;
}, 120_000);

describe("Tạo tài khoản", () => {
  it("admin tạo manager phạm vi 1 tòa → đăng nhập được, accessibleBuildingIds đúng tòa đó", async () => {
    const res = await createUser(admin, {
      name: "Nguyễn Quản Lý Mới", email: "  QuanLy.Moi@Demo.VN ", phone: "0901 234 567", role: "manager",
      passwordMode: "manual", password: "matkhau-moi-123", investorIds: [], buildingIds: [B.TD01],
    });
    expect(res.generatedPassword).toBeNull();
    const [row] = await db.select().from(users).where(eq(users.id, res.id));
    expect(row.email).toBe("quanly.moi@demo.vn");
    expect(row.active).toBe(true);
    expect(row.passwordHash).not.toContain("matkhau");
    expect(await verifyPassword("matkhau-moi-123", row.passwordHash)).toBe(true);
    expect(await verifyPassword("sai-mat-khau", row.passwordHash)).toBe(false);

    const u = await userByEmail("quanly.moi@demo.vn");
    expect(await accessibleBuildingIds(u)).toEqual([B.TD01]);

    // Audit có ghi, KHÔNG chứa mật khẩu
    const logs = await auditFor(res.id);
    expect(logs.map((l) => l.action)).toContain("user.create");
    expect(JSON.stringify(logs)).not.toContain("matkhau-moi-123");
    expect(JSON.stringify(logs)).not.toContain(row.passwordHash);
  });

  it("tự sinh mật khẩu: trả về 1 lần, đúng với hash, không nằm trong audit", async () => {
    const res = await createUser(admin, {
      name: "Kế Toán Hai", email: "ketoan2@demo.vn", role: "accountant", passwordMode: "generate",
      investorIds: [I.AP], buildingIds: [],
    });
    expect(res.generatedPassword).toMatch(/^[A-Za-z2-9]{12}$/);
    const [row] = await db.select().from(users).where(eq(users.id, res.id));
    expect(await verifyPassword(res.generatedPassword!, row.passwordHash)).toBe(true);
    expect(JSON.stringify(await auditFor(res.id))).not.toContain(res.generatedPassword!);
    const got = await accessibleBuildingIds(await userByEmail("ketoan2@demo.vn"));
    expect([...(got as string[])].sort()).toEqual([B.GV01, B.BT01].sort());
  });

  it("email trùng (khác hoa thường) → lỗi", async () => {
    await expect(createUser(admin, {
      name: "Trùng Email", email: "QUANLY.ANPHAT@demo.vn", role: "sales", passwordMode: "generate",
      investorIds: [I.AP],
    })).rejects.toThrow(BusinessError);
  });

  it("user không phải admin (manager An Phát) gọi service tạo user → ForbiddenError", async () => {
    const mgr = await userByEmail(DEMO.managerAP);
    await expect(createUser(mgr, {
      name: "Leo Thang", email: "leothang@demo.vn", role: "admin", passwordMode: "generate",
    })).rejects.toThrow(ForbiddenError);
    const [row] = await db.select().from(users).where(eq(users.email, "leothang@demo.vn"));
    expect(row).toBeUndefined();
  });

  it("vai trò khác admin không có phạm vi → lỗi", async () => {
    await expectFieldError(createUser(admin, {
      name: "Không Phạm Vi", email: "khongphamvi@demo.vn", role: "technician", passwordMode: "generate",
      investorIds: [], buildingIds: [],
    }), "scope", SCOPE_REQUIRED_MSG);
  });

  it("vai trò investor gán phạm vi tòa lẻ → lỗi", async () => {
    await expectFieldError(createUser(admin, {
      name: "CĐT Lẻ", email: "cdt.le@demo.vn", role: "investor", passwordMode: "generate",
      investorIds: [], buildingIds: [B.GV01],
    }), "scope", INVESTOR_ROLE_SCOPE_MSG);
    await expectFieldError(createUser(admin, {
      name: "CĐT Lẻ", email: "cdt.le@demo.vn", role: "investor", passwordMode: "generate",
      investorIds: [I.BM], buildingIds: [B.GV01],
    }), "scope", INVESTOR_ROLE_SCOPE_MSG);
  });

  it("mật khẩu tự đặt < 8 ký tự → lỗi; id phạm vi không tồn tại → lỗi", async () => {
    await expectFieldError(createUser(admin, {
      name: "Mật Khẩu Ngắn", email: "ngan@demo.vn", role: "sales", passwordMode: "manual", password: "1234567",
      investorIds: [I.AP],
    }), "password");
    await expect(createUser(admin, {
      name: "Tòa Ma", email: "toama@demo.vn", role: "sales", passwordMode: "generate",
      buildingIds: ["00000000-0000-4000-8000-000000000000"],
    })).rejects.toThrow(BusinessError);
  });

  it("chọn cả CĐT và tòa thuộc CĐT đó → chỉ lưu CĐT (bỏ tòa thừa)", async () => {
    const res = await createUser(admin, {
      name: "Sales Gộp", email: "sales.gop@demo.vn", role: "sales", passwordMode: "generate",
      investorIds: [I.AP], buildingIds: [B.GV01, B.TD01],
    });
    const sc = await db.select().from(userScopes).where(eq(userScopes.userId, res.id));
    expect(sc.filter((s) => s.investorId).map((s) => s.investorId)).toEqual([I.AP]);
    expect(sc.filter((s) => s.buildingId).map((s) => s.buildingId)).toEqual([B.TD01]);
  });
});

describe("Sửa tài khoản", () => {
  it("admin tự hạ vai trò chính mình → lỗi; tự khóa → lỗi", async () => {
    await expect(updateUser(admin, admin.id, {
      name: admin.name, role: "manager", active: true, investorIds: [I.AP],
    })).rejects.toThrow(BusinessError);
    await expect(updateUser(admin, admin.id, {
      name: admin.name, role: "admin", active: false,
    })).rejects.toThrow(BusinessError);
    const [row] = await db.select().from(users).where(eq(users.id, admin.id));
    expect(row.role).toBe("admin");
    expect(row.active).toBe(true);
  });

  it("đổi phạm vi → accessibleBuildingIds cập nhật đúng + audit scope_change", async () => {
    const mgrBM = await userByEmail(DEMO.managerBM);
    expect(await accessibleBuildingIds(mgrBM)).toEqual([B.TD01]);
    const r = await updateUser(admin, mgrBM.id, {
      name: mgrBM.name, phone: "", role: "manager", active: true, investorIds: [], buildingIds: [B.GV01, B.BT01],
    });
    expect(r.changed).toBe(true);
    const after = await accessibleBuildingIds(await userByEmail(DEMO.managerBM));
    expect([...(after as string[])].sort()).toEqual([B.GV01, B.BT01].sort());
    expect(after).not.toContain(B.TD01);
    const logs = await db.select().from(auditLogs)
      .where(and(eq(auditLogs.entityId, mgrBM.id), eq(auditLogs.action, "user.scope_change")));
    expect(logs).toHaveLength(1);
    expect(logs[0].data).toMatchObject({ from: { buildings: ["TD01"] }, to: { buildings: ["BT01", "GV01"] } });

    // Đổi sang CĐT Bình Minh (cả CĐT)
    await updateUser(admin, mgrBM.id, {
      name: mgrBM.name, role: "manager", active: true, investorIds: [I.BM], buildingIds: [],
    });
    expect(await accessibleBuildingIds(await userByEmail(DEMO.managerBM))).toEqual([B.TD01]);
  });

  it("đổi vai trò sang investor với phạm vi tòa lẻ → lỗi; đổi vai trò hợp lệ → audit role_change", async () => {
    const sales = await userByEmail(DEMO.sales);
    await expectFieldError(updateUser(admin, sales.id, {
      name: sales.name, role: "investor", active: true, buildingIds: [B.TD01],
    }), "scope", INVESTOR_ROLE_SCOPE_MSG);
    await updateUser(admin, sales.id, {
      name: sales.name, role: "technician", active: true, investorIds: sales.scope.investorIds, buildingIds: [],
    });
    const logs = await db.select().from(auditLogs)
      .where(and(eq(auditLogs.entityId, sales.id), eq(auditLogs.action, "user.role_change")));
    expect(logs[0]?.data).toMatchObject({ from: "sales", to: "technician" });
  });

  it("khóa user → sessions của user bị xóa, audit user.lock; mở khóa → user.unlock", async () => {
    const tech = await userByEmail(DEMO.technician);
    await addSession(tech.id, "test-token-tech-1");
    await addSession(tech.id, "test-token-tech-2");
    expect(await sessionCount(tech.id)).toBe(2);
    const r = await updateUser(admin, tech.id, {
      name: tech.name, role: "technician", active: false, investorIds: tech.scope.investorIds, buildingIds: tech.scope.buildingIds,
    });
    expect(r.revokedSessions).toBe(2);
    expect(await sessionCount(tech.id)).toBe(0);
    const [row] = await db.select().from(users).where(eq(users.id, tech.id));
    expect(row.active).toBe(false);
    const actions = (await auditFor(tech.id)).map((l) => l.action);
    expect(actions).toContain("user.lock");
    expect(actions).not.toContain("user.scope_change");

    await updateUser(admin, tech.id, {
      name: tech.name, role: "technician", active: true, investorIds: tech.scope.investorIds, buildingIds: tech.scope.buildingIds,
    });
    expect((await auditFor(tech.id)).map((l) => l.action)).toContain("user.unlock");
  });

  it("non-admin không sửa được tài khoản (Forbidden)", async () => {
    const mgr = await userByEmail(DEMO.managerAP);
    const acc = await userByEmail(DEMO.accountant);
    await expect(updateUser(mgr, acc.id, {
      name: "Hack", role: "admin", active: true,
    })).rejects.toThrow(ForbiddenError);
    await expect(resetUserPassword(mgr, acc.id)).rejects.toThrow(ForbiddenError);
    await expect(revokeUserSessions(mgr, acc.id)).rejects.toThrow(ForbiddenError);
  });

  it("id không tồn tại / sai định dạng → NotFoundError", async () => {
    await expect(updateUser(admin, "khong-phai-uuid", { name: "x", role: "admin", active: true })).rejects.toThrow(NotFoundError);
    await expect(resetUserPassword(admin, "00000000-0000-4000-8000-000000000000")).rejects.toThrow(NotFoundError);
  });
});

describe("Mật khẩu & phiên", () => {
  it("đặt lại mật khẩu: mật khẩu mới đúng, mật khẩu cũ sai, phiên bị thu hồi, audit không chứa mật khẩu", async () => {
    const acc = await userByEmail(DEMO.accountant);
    await addSession(acc.id, "test-token-acc-1");
    const { password, revokedSessions } = await resetUserPassword(admin, acc.id);
    expect(revokedSessions).toBe(1);
    expect(await sessionCount(acc.id)).toBe(0);
    const [row] = await db.select().from(users).where(eq(users.id, acc.id));
    expect(await verifyPassword(password, row.passwordHash)).toBe(true);
    expect(await verifyPassword("demo1234", row.passwordHash)).toBe(false);
    const logs = await auditFor(acc.id);
    expect(logs.map((l) => l.action)).toContain("user.password_reset");
    expect(JSON.stringify(logs)).not.toContain(password);
  });

  it("admin không tự đặt lại mật khẩu của chính mình tại đây", async () => {
    await expect(resetUserPassword(admin, admin.id)).rejects.toThrow(BusinessError);
  });

  it("thu hồi phiên: xóa hết sessions + audit", async () => {
    const inv = await userByEmail(DEMO.investorAP);
    await addSession(inv.id, "test-token-inv-1");
    const r = await revokeUserSessions(admin, inv.id);
    expect(r).toEqual({ revokedSessions: 1, self: false });
    expect(await sessionCount(inv.id)).toBe(0);
    expect((await auditFor(inv.id)).map((l) => l.action)).toContain("user.sessions_revoke");
  });
});

describe("Chủ đầu tư", () => {
  it("tạo CĐT: mã viết hoa, trùng mã (khác hoa thường) → lỗi, non-admin → Forbidden", async () => {
    const id = await createInvestor(admin, { code: " hp ", name: "CĐT Hưng Phát", phone: "0900 999 888" });
    const [row] = await db.select().from(investors).where(eq(investors.id, id));
    expect(row.code).toBe("HP");
    await expect(createInvestor(admin, { code: "ap", name: "Trùng" })).rejects.toThrow(BusinessError);
    await expect(createInvestor(await userByEmail(DEMO.managerAP), { code: "XX", name: "Không quyền" })).rejects.toThrow(ForbiddenError);
    await expect(updateInvestor(admin, id, { code: "BM", name: "Đổi trùng" })).rejects.toThrow(BusinessError);
    expect((await updateInvestor(admin, id, { code: "HP2", name: "CĐT Hưng Phát 2", phone: "0900 999 888" })).changed).toBe(true);
    expect((await auditFor(id)).map((l) => l.action).sort()).toEqual(["investor.create", "investor.update"]);
  });

  it("lưu trữ CĐT chỉ khi không còn tòa đang hoạt động", async () => {
    await expect(archiveInvestor(admin, I.AP)).rejects.toThrow(/2 tòa nhà đang hoạt động/);
    const id = await createInvestor(admin, { code: "TMP", name: "CĐT Tạm" });
    await archiveInvestor(admin, id);
    const [row] = await db.select().from(investors).where(eq(investors.id, id));
    expect(row.archivedAt).not.toBeNull();
    // CĐT đã lưu trữ không gán phạm vi được
    await expect(createUser(admin, {
      name: "Theo CĐT Tạm", email: "theotmp@demo.vn", role: "sales", passwordMode: "generate", investorIds: [id],
    })).rejects.toThrow(BusinessError);
    await restoreInvestor(admin, id);
    const [row2] = await db.select().from(investors).where(eq(investors.id, id));
    expect(row2.archivedAt).toBeNull();
  });
});

describe("Truy vấn", () => {
  it("danh sách CĐT có số tòa, số phòng, số người dùng", async () => {
    const list = await listInvestors(admin);
    const ap = list.find((i) => i.code === "AP")!;
    expect(ap.buildingCount).toBe(2);
    expect(ap.roomCount).toBeGreaterThan(0);
    expect(ap.userCount).toBeGreaterThan(0);
    expect(await listInvestors(await userByEmail(DEMO.managerAP))).toEqual(expect.any(Array));
  });

  it("danh sách user có tóm tắt phạm vi, lọc vai trò & tìm kiếm; không lộ password_hash", async () => {
    const all = await listUsers(admin, { q: "anphat" });
    expect(all.map((u) => u.email)).toEqual(expect.arrayContaining(["quanly.anphat@demo.vn", "cdt.anphat@demo.vn"]));
    const inv = await listUsers(admin, { role: "investor", q: "anphat" });
    expect(inv.map((u) => u.email)).toEqual(["cdt.anphat@demo.vn"]);
    expect(inv[0].scopeLabels).toEqual(["CĐT An Phát"]);
    expect(JSON.stringify(all)).not.toContain("$2");
    const adm = await listUsers(admin, { role: "admin" });
    expect(adm[0].scopeLabels).toEqual(["Toàn hệ thống"]);
    // Ký tự đặc biệt LIKE không làm lộ toàn bộ danh sách
    expect(await listUsers(admin, { q: "%" })).toHaveLength(0);
  });

  it("chi tiết user: non-admin không xem được; nhật ký kiểm toán: non-admin không thấy bản ghi người dùng", async () => {
    const mgr = await userByEmail(DEMO.managerAP);
    const target = await userByEmail(DEMO.accountant);
    expect(await getUserDetail(mgr, target.id)).toBeNull();
    const detail = await getUserDetail(admin, target.id);
    expect(detail?.user.email).toBe(DEMO.accountant);
    expect(JSON.stringify(detail)).not.toContain("passwordHash");

    const adminLogs = await listAuditLogs(admin, { entityType: "user" });
    expect(adminLogs.length).toBeGreaterThan(0);
    expect(await listAuditLogs(mgr, { entityType: "user" })).toHaveLength(0);
    const byAction = await listAuditLogs(admin, { action: "user.lock" });
    expect(byAction.every((l) => l.action === "user.lock")).toBe(true);
  });
});

describe("Tài khoản được CẤP: bắt buộc đổi mật khẩu", () => {
  it("createUser → mustChangePassword = true; tự đổi mật khẩu → false + audit; đặt lại → true", async () => {
    const { changeOwnPassword } = await import("@/core/auth/change-password");
    const res = await createUser(admin, {
      name: "Chủ Nhà Mới", email: "chunha.moi@demo.vn", role: "owner",
      passwordMode: "manual", password: "tam-thoi-123", investorIds: [], buildingIds: [B.TD01],
    });
    const flag = async () => (await db.select({ f: users.mustChangePassword }).from(users).where(eq(users.id, res.id)))[0].f;
    expect(await flag()).toBe(true);
    const u = await userByEmail("chunha.moi@demo.vn");
    expect(u.role).toBe("owner");

    await expect(changeOwnPassword(res.id, { current: "sai-mat-khau", next: "moi-12345678", confirm: "moi-12345678" })).rejects.toBeInstanceOf(BusinessError);
    await expect(changeOwnPassword(res.id, { current: "tam-thoi-123", next: "tam-thoi-123", confirm: "tam-thoi-123" })).rejects.toBeInstanceOf(BusinessError);
    await addSession(res.id, "tok-keep");
    await addSession(res.id, "tok-other");
    const out = await changeOwnPassword(res.id, { current: "tam-thoi-123", next: "moi-12345678", confirm: "moi-12345678" }, "tok-keep");
    expect(out.wasForced).toBe(true);
    expect(await flag()).toBe(false);
    expect((await db.select().from(sessions).where(eq(sessions.userId, res.id))).map((s) => s.token)).toEqual(["tok-keep"]);
    const [row] = await db.select().from(users).where(eq(users.id, res.id));
    expect(await verifyPassword("moi-12345678", row.passwordHash)).toBe(true);
    expect((await auditFor(res.id)).some((a) => a.action === "user.change_own_password")).toBe(true);

    await resetUserPassword(admin, res.id);
    expect(await flag()).toBe(true);
  });

  it("tài khoản demo seed không bị buộc đổi mật khẩu", async () => {
    const [row] = await db.select({ f: users.mustChangePassword }).from(users).where(eq(users.email, DEMO.ownerBM));
    expect(row.f).toBe(false);
  });

  it("Chủ nhà KHÔNG tạo được tài khoản (không có user.manage)", async () => {
    const owner = await userByEmail(DEMO.ownerBM);
    await expect(createUser(owner, {
      name: "Người lạ", email: "nguoila@demo.vn", role: "owner", passwordMode: "generate", investorIds: [I.BM], buildingIds: [],
    })).rejects.toBeInstanceOf(ForbiddenError);
    const [dup] = await db.select().from(users).where(eq(users.email, "nguoila@demo.vn"));
    expect(dup).toBeUndefined();
  });
});
