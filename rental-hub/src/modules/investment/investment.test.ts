/**
 * Test tích hợp module Kế hoạch đầu tư với CSDL demo (PGlite trong bộ nhớ).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import type { DB } from "@/db/client";
import type { SessionUser } from "@/core/auth/session";
import { auditLogs, buildings, investors, users } from "@/db/schema/core";
import { investmentExpenses, investmentProjects } from "@/db/schema/investment";
import { ForbiddenError, NotFoundError } from "@/core/errors";
import { todayISO } from "@/core/format";
import { computeInvestment, parseInputs, sampleMasterLeaseInputs } from "./model";
import { budgetByCategory, summarizeExpenses } from "./logic";
import { addExpense, changeProjectStatus, duplicateProject, saveProject } from "./service";
import { getBuildingActuals, getInvestmentWidget, getProject, listExpenses, listProjects } from "./queries";
import { seedInvestmentDemo } from "./seed";

let db: DB;
let admin: SessionUser;
let mgrAP: SessionUser;
let invAP: SessionUser;
let invBM: SessionUser;
let ap: typeof investors.$inferSelect;
let gv: typeof buildings.$inferSelect;
let projectId: string;

beforeAll(async () => {
  db = await setupTestDb();
  admin = await userByEmail(DEMO.admin);
  mgrAP = await userByEmail(DEMO.managerAP);
  invAP = await userByEmail(DEMO.investorAP);
  invBM = await userByEmail(DEMO.investorBM);
  ap = (await db.select().from(investors).where(eq(investors.code, "AP")))[0];
  gv = (await db.select().from(buildings).where(eq(buildings.code, "GV01")))[0];
}, 120_000);

describe("Lưu dự án", () => {
  it("admin lưu dự án mới gắn CĐT An Phát: có mã, summary, audit", async () => {
    projectId = await saveProject(admin, {
      meta: { name: "Dự án thử — thuê nhà 6 tầng", status: "evaluating", investorId: ap.id, districtOld: "Gò Vấp" },
      inputs: sampleMasterLeaseInputs(),
    });
    const [p] = await db.select().from(investmentProjects).where(eq(investmentProjects.id, projectId));
    expect(p.code).toMatch(/^DT-\d{3}$/);
    expect(p.createdBy).toBe(admin.id);
    expect(p.investorId).toBe(ap.id);
    const s = p.summary as Record<string, number>;
    expect(s.paybackMonth).toBe(17);
    expect(Math.abs(s.totalCapitalNeeded - 1_626_407_989)).toBeLessThanOrEqual(2);
    expect(parseInputs(p.inputs)).not.toBeNull();
    const audits = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, projectId), eq(auditLogs.action, "investment.create")));
    expect(audits).toHaveLength(1);
  });

  it("cập nhật: đổi thông số → summary tính lại; gắn tòa thì tự điền CĐT của tòa", async () => {
    const inputs = sampleMasterLeaseInputs();
    inputs.revenue.stableOccupancy = 0.85;
    await saveProject(admin, { id: projectId, meta: { name: "Dự án thử — thuê nhà 6 tầng", status: "evaluating", buildingId: gv.id }, inputs });
    const [p] = await db.select().from(investmentProjects).where(eq(investmentProjects.id, projectId));
    expect(p.buildingId).toBe(gv.id);
    expect(p.investorId).toBe(gv.investorId);
    expect((p.summary as Record<string, number>).paybackMonth).toBeGreaterThan(17);
    // trả lại thông số mẫu
    await saveProject(admin, { id: projectId, meta: { name: "Dự án thử — thuê nhà 6 tầng", status: "evaluating", investorId: ap.id }, inputs: sampleMasterLeaseInputs() });
  });

  it("thông số sai → lỗi kèm đường dẫn ô", async () => {
    const bad = sampleMasterLeaseInputs() as unknown as { contractMonths: number };
    bad.contractMonths = 500;
    await expect(saveProject(admin, { meta: { name: "Sai thông số" }, inputs: bad })).rejects.toMatchObject({
      fieldErrors: { "inputs.contractMonths": expect.any(String) },
    });
  });

  it("DEMO.managerAP không lưu được (thiếu investment.manage)", async () => {
    await expect(saveProject(mgrAP, { meta: { name: "Quản lý tự lập" }, inputs: sampleMasterLeaseInputs() })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(saveProject(mgrAP, { id: projectId, meta: { name: "Sửa trộm" }, inputs: sampleMasterLeaseInputs() })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(changeProjectStatus(mgrAP, { id: projectId, status: "approved" })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("Phạm vi xem", () => {
  it("CĐT An Phát + quản lý An Phát xem được; CĐT Bình Minh KHÔNG xem được dự án gắn An Phát", async () => {
    expect(await getProject(invAP, projectId)).not.toBeNull();
    expect(await getProject(mgrAP, projectId)).not.toBeNull();
    expect(await getProject(invBM, projectId)).toBeNull();
    expect((await listProjects(invBM)).map((p) => p.id)).not.toContain(projectId);
    expect((await listProjects(invAP)).map((p) => p.id)).toContain(projectId);
    expect(await listExpenses(invBM, projectId)).toBeNull();
    expect(await getProject(invBM, "not-a-uuid")).toBeNull();
  });

  it("dự án không gắn CĐT/tòa chỉ admin và người tạo thấy", async () => {
    const id = await saveProject(admin, { meta: { name: "Dự án nội bộ chưa gắn CĐT" }, inputs: sampleMasterLeaseInputs() });
    expect(await getProject(admin, id)).not.toBeNull();
    expect(await getProject(invAP, id)).toBeNull();
    expect(await getProject(mgrAP, id)).toBeNull();
  });

  it("lọc danh sách theo trạng thái / CĐT", async () => {
    const list = await listProjects(admin, { status: "evaluating", investorId: ap.id });
    expect(list.every((p) => p.status === "evaluating" && p.investorId === ap.id)).toBe(true);
    expect(list.find((p) => p.id === projectId)?.summary?.paybackMonth).toBe(17);
  });
});

describe("Giải ngân thực tế", () => {
  it("thêm khoản chi và tổng hợp đúng theo hạng mục", async () => {
    await addExpense(admin, { projectId, category: "furniture", description: "Giường tủ đợt 1", amount: "300tr", spentAt: "2026-11-01" });
    await addExpense(admin, { projectId, category: "furniture", description: "Giường tủ đợt 2", amount: "250.000.000", spentAt: "2026-11-10", vendor: "Xưởng mộc (mẫu)" });
    await addExpense(admin, { projectId, category: "renovation", description: "Sơn sửa", amount: "50tr", spentAt: "2026-11-05" });
    await addExpense(admin, { projectId, category: "renovation", description: "Điều chỉnh hóa đơn sơn", amount: "-5tr", spentAt: "2026-11-06", note: "Nhà thầu giảm giá" });
    const rows = await listExpenses(admin, projectId);
    expect(rows).toHaveLength(4);
    const [p] = await db.select().from(investmentProjects).where(eq(investmentProjects.id, projectId));
    const r = computeInvestment(parseInputs(p.inputs)!);
    const sum = summarizeExpenses(budgetByCategory(r), rows!);
    const furniture = sum.rows.find((x) => x.key === "furniture")!;
    expect(furniture.spent).toBe(550_000_000);
    expect(furniture.count).toBe(2);
    expect(furniture.budget).toBe(533_459_990);
    expect(furniture.over).toBe(true);
    const reno = sum.rows.find((x) => x.key === "renovation")!;
    expect(reno.spent).toBe(45_000_000);
    expect(reno.over).toBe(false);
    expect(reno.usedPct).toBeCloseTo(45_000_000 / 79_500_000, 6);
    expect(sum.totalSpent).toBe(595_000_000);
    expect(sum.overCount).toBe(1);
    const audits = await db.select().from(auditLogs).where(eq(auditLogs.action, "investment.expense"));
    expect(audits.length).toBeGreaterThanOrEqual(4);
  });

  it("chặn: số âm không lý do, ngày tương lai, hạng mục lạ, người không có quyền", async () => {
    await expect(addExpense(admin, { projectId, category: "furniture", description: "Âm", amount: "-1tr", spentAt: "2026-11-01" })).rejects.toThrow();
    await expect(addExpense(admin, { projectId, category: "furniture", description: "Tương lai", amount: "1tr", spentAt: "2999-01-01" })).rejects.toThrow(/tương lai/);
    await expect(addExpense(admin, { projectId, category: "xyz", description: "Lạ", amount: "1tr", spentAt: todayISO() })).rejects.toThrow();
    // Nhà đầu tư Bình Minh: dự án An Phát ngoài phạm vi → như không tồn tại; quản lý: thiếu investment.manage
    await expect(addExpense(invBM, { projectId, category: "furniture", description: "CĐT khác", amount: "1tr", spentAt: todayISO() })).rejects.toBeInstanceOf(NotFoundError);
    await expect(addExpense(mgrAP, { projectId, category: "furniture", description: "Quản lý", amount: "1tr", spentAt: todayISO() })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("Nhân bản · trạng thái · kế hoạch vs thực tế · widget · seed", () => {
  it("nhân bản ra dự án Nháp mới, đổi trạng thái có audit", async () => {
    const copyId = await duplicateProject(admin, projectId);
    const [c] = await db.select().from(investmentProjects).where(eq(investmentProjects.id, copyId));
    expect(c.status).toBe("draft");
    expect(c.name).toContain("phương án mới");
    expect(c.inputs).toEqual((await db.select().from(investmentProjects).where(eq(investmentProjects.id, projectId)))[0].inputs);
    expect(await changeProjectStatus(admin, { id: copyId, status: "rejected" })).toBe("rejected");
    await expect(changeProjectStatus(admin, { id: copyId, status: "xyz" })).rejects.toThrow();
    await expect(duplicateProject(admin, "00000000-0000-0000-0000-000000000000")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("số liệu thực tế của tòa: chỉ khi có phạm vi tòa", async () => {
    const a = await getBuildingActuals(mgrAP, gv.id);
    expect(a).not.toBeNull();
    expect(a!.rooms.total).toBeGreaterThan(0);
    expect(a!.rooms.occupancy).not.toBeNull();
    expect(await getBuildingActuals(invBM, gv.id)).toBeNull();
    expect(await getBuildingActuals(mgrAP, null)).toBeNull();
  });

  it("widget tổng quan đếm theo trạng thái trong phạm vi", async () => {
    const w = await getInvestmentWidget(invBM);
    expect(w.recent.every((p) => p.investorId !== ap.id)).toBe(true);
    const wa = await getInvestmentWidget(admin);
    expect(wa.total).toBeGreaterThanOrEqual(3);
    expect(wa.recent.length).toBeLessThanOrEqual(3);
  });

  it("seedInvestmentDemo tạo 2 dự án mẫu có summary, chạy lại không trùng", async () => {
    const [adm] = await db.select().from(users).where(eq(users.email, DEMO.admin));
    await seedInvestmentDemo(db, { adminId: adm.id, investorId: ap.id });
    await seedInvestmentDemo(db, { adminId: adm.id, investorId: ap.id });
    const seeded = (await db.select().from(investmentProjects)).filter((p) => p.name.startsWith("Dự án mẫu 51 phòng"));
    expect(seeded).toHaveLength(2);
    const main = seeded.find((p) => p.status === "evaluating")!;
    expect((main.summary as Record<string, number>).paybackMonth).toBe(17);
    const safe = seeded.find((p) => p.status === "draft")!;
    expect((safe.summary as Record<string, number>).paybackMonth).toBeGreaterThan(17);
    expect(safe.address).toContain("(mẫu)");
  });
});

describe("Nhà đầu tư tự lập & theo dõi dự án của mình (investment.manage + phạm vi CĐT)", () => {
  it("NĐT An Phát tạo dự án cho CĐT của mình, sửa & ghi chi được", async () => {
    const id = await saveProject(invAP, { meta: { name: "Căn mới của NĐT An Phát", investorId: ap.id }, inputs: sampleMasterLeaseInputs() });
    const [p] = await db.select().from(investmentProjects).where(eq(investmentProjects.id, id));
    expect(p.investorId).toBe(ap.id);
    expect(p.createdBy).toBe(invAP.id);
    await saveProject(invAP, { id, meta: { name: "Căn mới của NĐT An Phát (sửa)", investorId: ap.id }, inputs: sampleMasterLeaseInputs() });
    await addExpense(invAP, { projectId: id, category: "furniture", description: "Đặt cọc nội thất", amount: "20tr", spentAt: todayISO() });
    expect((await listExpenses(invAP, id))!.length).toBe(1);
    expect(await getProject(invBM, id)).toBeNull();
  });

  it("CHẶN: NĐT Bình Minh tạo / chuyển dự án sang CĐT hoặc tòa ngoài phạm vi", async () => {
    await expect(saveProject(invBM, { meta: { name: "Lấn CĐT khác", investorId: ap.id }, inputs: sampleMasterLeaseInputs() })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(saveProject(invBM, { meta: { name: "Lấn tòa khác", buildingId: gv.id }, inputs: sampleMasterLeaseInputs() })).rejects.toBeInstanceOf(ForbiddenError);
    // sửa dự án An Phát → không thấy
    await expect(saveProject(invBM, { id: projectId, meta: { name: "Sửa trộm" }, inputs: sampleMasterLeaseInputs() })).rejects.toBeInstanceOf(NotFoundError);
    // dự án của mình rồi đổi sang CĐT khác → chặn
    const own = await saveProject(invBM, { meta: { name: "Dự án riêng Bình Minh" }, inputs: sampleMasterLeaseInputs() });
    await expect(saveProject(invBM, { id: own, meta: { name: "Đổi CĐT", investorId: ap.id }, inputs: sampleMasterLeaseInputs() })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("dự án không gắn CĐT: chỉ người tạo + admin thấy", async () => {
    const id = await saveProject(invBM, { meta: { name: "Thăm dò căn mới (chưa gắn CĐT)" }, inputs: sampleMasterLeaseInputs() });
    expect(await getProject(invBM, id)).not.toBeNull();
    expect(await getProject(admin, id)).not.toBeNull();
    expect(await getProject(invAP, id)).toBeNull();
    expect(await getProject(mgrAP, id)).toBeNull();
    expect((await listProjects(invAP)).map((p) => p.id)).not.toContain(id);
  });
});

describe("Thêm khoản chi vào bảng investment_expenses đúng dự án", () => {
  it("expense lưu đúng projectId", async () => {
    const rows = await db.select().from(investmentExpenses).where(eq(investmentExpenses.projectId, projectId));
    expect(rows.every((r) => r.createdBy === admin.id)).toBe(true);
  });
});
