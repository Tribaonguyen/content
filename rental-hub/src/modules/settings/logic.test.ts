import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/core/permissions";
import {
  PERMISSION_GROUPS, ROLE_DESCRIPTIONS, ROLE_SHORT, grantableRoles, auditEntityHref, canManageTarget, compactJson, createUserSchema, escapeLike, generatePassword,
  grantError, investorSchema, normalizeScope, scopeRuleError, scopeSummary, INVESTOR_ROLE_SCOPE_MSG, SCOPE_REQUIRED_MSG,
} from "./logic";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("Ma trận quyền", () => {
  it("mỗi permission thuộc đúng 1 nhóm hiển thị", () => {
    const flat = PERMISSION_GROUPS.flatMap((g) => g.permissions);
    expect([...flat].sort()).toEqual([...PERMISSIONS].sort());
    expect(new Set(flat).size).toBe(flat.length);
  });
});

describe("Luật phạm vi theo vai trò", () => {
  it("admin không cần phạm vi; vai trò khác cần ≥ 1", () => {
    expect(scopeRuleError("admin", { investorIds: [], buildingIds: [] })).toBeNull();
    expect(scopeRuleError("manager", { investorIds: [], buildingIds: [] })).toBe(SCOPE_REQUIRED_MSG);
    expect(scopeRuleError("manager", { investorIds: [], buildingIds: [U(1)] })).toBeNull();
  });
  it("investor chỉ được phạm vi CĐT", () => {
    expect(scopeRuleError("investor", { investorIds: [U(1)], buildingIds: [] })).toBeNull();
    expect(scopeRuleError("investor", { investorIds: [], buildingIds: [U(2)] })).toBe(INVESTOR_ROLE_SCOPE_MSG);
  });
  it("chuẩn hóa: bỏ trùng, bỏ tòa đã thuộc CĐT được chọn, admin → rỗng", () => {
    const map = new Map([[U(10), U(1)], [U(11), U(2)]]);
    expect(normalizeScope("sales", { investorIds: [U(1), U(1)], buildingIds: [U(10), U(11), U(11)] }, map))
      .toEqual({ investorIds: [U(1)], buildingIds: [U(11)] });
    expect(normalizeScope("admin", { investorIds: [U(1)], buildingIds: [U(11)] }, map)).toEqual({ investorIds: [], buildingIds: [] });
  });
});

describe("Chống leo thang quyền", () => {
  const admin = { id: U(100), role: "admin" as const, scope: { investorIds: [], buildingIds: [] } };
  const mgr = { id: U(101), role: "manager" as const, scope: { investorIds: [U(1)], buildingIds: [] } };
  const mgrBuildings = [U(10), U(12)];

  it("admin cấp gì cũng được", () => {
    expect(grantError(admin, "all", { role: "admin", investorIds: [], buildingIds: [] })).toBeNull();
  });
  it("vai trò khác không cấp được admin, vai trò cao hơn, phạm vi ngoài mình", () => {
    expect(grantError(mgr, mgrBuildings, { role: "admin", investorIds: [], buildingIds: [] })).toMatch(/Quản trị/);
    expect(grantError(mgr, mgrBuildings, { role: "technician", investorIds: [U(2)], buildingIds: [] })).toMatch(/phạm vi/);
    expect(grantError(mgr, mgrBuildings, { role: "technician", investorIds: [], buildingIds: [U(11)] })).toMatch(/phạm vi/);
    expect(grantError(mgr, mgrBuildings, { role: "technician", investorIds: [U(1)], buildingIds: [U(12)] })).toBeNull();
    // accountant ⊆ manager; nhưng investor.manage/user.manage không thuộc manager
    expect(grantError({ ...mgr, role: "technician" }, mgrBuildings, { role: "manager", investorIds: [U(1)], buildingIds: [] }))
      .toMatch(/nhiều quyền hơn/);
  });
  it("quản lý tài khoản: không đụng admin, không đụng user ngoài phạm vi / không phạm vi", () => {
    expect(canManageTarget(admin, "all", { id: U(5), role: "admin", investorIds: [], buildingIds: [] })).toBe(true);
    expect(canManageTarget(mgr, mgrBuildings, { id: U(5), role: "admin", investorIds: [], buildingIds: [] })).toBe(false);
    expect(canManageTarget(mgr, mgrBuildings, { id: U(5), role: "sales", investorIds: [], buildingIds: [] })).toBe(false);
    expect(canManageTarget(mgr, mgrBuildings, { id: U(5), role: "sales", investorIds: [U(1), U(2)], buildingIds: [] })).toBe(false);
    expect(canManageTarget(mgr, mgrBuildings, { id: U(5), role: "sales", investorIds: [], buildingIds: [U(10)] })).toBe(true);
  });
});

describe("Mật khẩu ngẫu nhiên", () => {
  it("đủ dài, đủ loại ký tự, không ký tự dễ nhầm, không lặp", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const p = generatePassword();
      expect(p).toHaveLength(12);
      expect(p).toMatch(/[A-Z]/);
      expect(p).toMatch(/[a-z]/);
      expect(p).toMatch(/[2-9]/);
      expect(p).not.toMatch(/[0O1lI]/);
      seen.add(p);
    }
    expect(seen.size).toBe(200);
    expect(generatePassword(4)).toHaveLength(8); // không ngắn hơn tối thiểu
  });
});

describe("Schema", () => {
  it("email chuẩn hóa chữ thường; mật khẩu tự đặt ≥ 8; scope lỗi gắn vào field scope", () => {
    const ok = createUserSchema.parse({
      name: "  Lê Văn A ", email: " A@B.VN ", role: "manager", passwordMode: "manual", password: "12345678", buildingIds: U(1),
    });
    expect(ok.email).toBe("a@b.vn");
    expect(ok.name).toBe("Lê Văn A");
    expect(ok.buildingIds).toEqual([U(1)]);
    expect(ok.investorIds).toEqual([]);
    const bad = createUserSchema.safeParse({ name: "Lê Văn A", email: "a@b.vn", role: "manager", passwordMode: "manual", password: "123" });
    expect(bad.success).toBe(false);
    expect(bad.error!.issues.map((i) => i.path.join("."))).toEqual(expect.arrayContaining(["password", "scope"]));
    expect(createUserSchema.safeParse({ name: "A B", email: "a@b.vn", role: "superuser" }).success).toBe(false);
    expect(createUserSchema.safeParse({ name: "A B", email: "a@b.vn", role: "sales", investorIds: ["'; drop"] }).success).toBe(false);
  });
  it("mã CĐT viết hoa, chỉ ký tự hợp lệ", () => {
    expect(investorSchema.parse({ code: " ap-2 ", name: "CĐT X" }).code).toBe("AP-2");
    expect(investorSchema.safeParse({ code: "Á P", name: "CĐT X" }).success).toBe(false);
    expect(investorSchema.parse({ code: "AP", name: "CĐT X", email: "", phone: "" })).toMatchObject({ email: null, phone: null, note: null });
  });
});

describe("Hiển thị", () => {
  it("tóm tắt phạm vi", () => {
    expect(scopeSummary("admin", [])).toEqual(["Toàn hệ thống"]);
    expect(scopeSummary("manager", [{ investorName: "CĐT An Phát" }, { buildingCode: "TD01" }, { investorName: "Hưng Thịnh" }]))
      .toEqual(["CĐT An Phát", "Tòa TD01", "CĐT Hưng Thịnh"]);
  });
  it("escape LIKE, JSON gọn, link đối tượng", () => {
    expect(escapeLike("50%_a\\")).toBe("50\\%\\_a\\\\");
    expect(compactJson({ a: "x".repeat(200) }, 20)).toHaveLength(20);
    expect(compactJson(null)).toBe("");
    expect(auditEntityHref("user", U(1))).toBe(`/settings/users/${U(1)}`);
    expect(auditEntityHref("invoice", "abc")).toBeNull();
    expect(auditEntityHref("unknown", U(1))).toBeNull();
  });
});

describe("Vai Chủ nhà (owner) / Nhà đầu tư", () => {
  const mgr = { id: U(101), role: "manager" as const, scope: { investorIds: [U(1)], buildingIds: [] } };
  const acc = { id: U(102), role: "accountant" as const, scope: { investorIds: [U(1)], buildingIds: [] } };
  const admin = { id: U(100), role: "admin" as const, scope: { investorIds: [], buildingIds: [] } };

  it("owner được phạm vi theo CĐT hoặc tòa lẻ (như quản lý); investor chỉ theo CĐT", () => {
    expect(scopeRuleError("owner", { investorIds: [U(1)], buildingIds: [] })).toBeNull();
    expect(scopeRuleError("owner", { investorIds: [], buildingIds: [U(10)] })).toBeNull();
    expect(scopeRuleError("owner", { investorIds: [], buildingIds: [] })).toBe(SCOPE_REQUIRED_MSG);
    expect(scopeRuleError("investor", { investorIds: [], buildingIds: [U(10)] })).toBe(INVESTOR_ROLE_SCOPE_MSG);
  });

  it("chống leo thang: quyền owner ⊆ manager nên quản lý (nếu có user.manage) cấp được owner trong phạm vi; kế toán thì không", () => {
    expect(grantError(mgr, [U(10)], { role: "owner", investorIds: [U(1)], buildingIds: [] })).toBeNull();
    expect(grantError(mgr, [U(10)], { role: "owner", investorIds: [U(2)], buildingIds: [] })).toMatch(/phạm vi/);
    expect(grantError(acc, [U(10)], { role: "owner", investorIds: [U(1)], buildingIds: [] })).toMatch(/nhiều quyền hơn/);
    // owner không cấp được vai nào nhiều quyền hơn mình (vd manager/admin)
    const owner = { id: U(103), role: "owner" as const, scope: { investorIds: [U(1)], buildingIds: [] } };
    expect(grantError(owner, [U(10)], { role: "manager", investorIds: [U(1)], buildingIds: [] })).toMatch(/nhiều quyền hơn/);
    expect(grantError(owner, [U(10)], { role: "admin", investorIds: [], buildingIds: [] })).toMatch(/Quản trị/);
  });

  it("thẻ vai trò: đủ 7 vai, Chủ nhà đứng đầu, có mô tả ngắn & dài", () => {
    const roles = grantableRoles(admin);
    expect(roles.map((r) => r.value)).toEqual(["owner", "sales", "investor", "manager", "accountant", "technician", "admin"]);
    for (const r of roles) {
      expect(r.short).toBe(ROLE_SHORT[r.value]);
      expect(ROLE_DESCRIPTIONS[r.value].length).toBeGreaterThan(10);
    }
  });
});
