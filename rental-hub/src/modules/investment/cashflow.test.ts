/** Dòng tiền kế hoạch vs thực tế: logic thuần + tích hợp CSDL demo (số liệu & phạm vi). */
import { beforeAll, describe, expect, it } from "vitest";
import { and, eq, ne, sql } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import type { DB } from "@/db/client";
import type { SessionUser } from "@/core/auth/session";
import { buildings, investors } from "@/db/schema/core";
import { invoices, payments } from "@/db/schema/billing";
import { computeInvestment, sampleMasterLeaseInputs } from "./model";
import { buildProjectCashflow, combineCashflows } from "./cashflow";
import { addExpense, saveProject } from "./service";
import { getCashflowOverview } from "./queries";

describe("buildProjectCashflow (thuần)", () => {
  const inputs = { ...sampleMasterLeaseInputs(), startDate: "2026-01-15" };
  const r = computeInvestment(inputs);

  it("kế hoạch: tháng 0 gộp vào kỳ đầu, lũy kế khớp mô hình, hòa vốn đúng kỳ", () => {
    const cf = buildProjectCashflow(inputs, r, new Map(), new Map(), "2026-03")!;
    expect(cf.rows).toHaveLength(inputs.contractMonths);
    expect(cf.rows[0].period).toBe("2026-01");
    expect(cf.rows[0].planNet).toBe(r.months[0].netCashFlow + r.months[1].netCashFlow);
    expect(cf.rows[0].planInvest).toBe(r.initialInvestment);
    expect(cf.rows[5].planCum).toBe(r.months[6].cumulative);
    expect(cf.planBreakEven).toBe("2027-05"); // hoàn vốn tháng 17
    expect(cf.rows[3].future).toBe(true);
    expect(cf.rows[3].actualCum).toBeNull();
  });

  it("thực tế: chi trước ngày ký gộp vào kỳ đầu; lũy kế = thu − chi; cảnh báo lệch > 10%", () => {
    const exp = new Map([["2025-12", 100_000_000], ["2026-01", 2_000_000_000]]);
    const rec = new Map([["2026-01", 0], ["2026-02", 50_000_000]]);
    const cf = buildProjectCashflow(inputs, r, exp, rec, "2026-03")!;
    expect(cf.rows[0].actualInvest).toBe(2_100_000_000);
    expect(cf.rows[1].actualCum).toBe(-2_100_000_000 + 50_000_000);
    expect(cf.toDate.actualIn).toBe(50_000_000); // kỳ 01, 02 (đã chốt)
    expect(cf.toDate.planIn).toBe(cf.rows[0].planIn + cf.rows[1].planIn);
    const kinds = cf.warnings.map((w) => w.kind);
    expect(kinds).toContain("invest_over");
    expect(kinds).toContain("income_low");
    expect(cf.actualBreakEven).toBeNull();
  });

  it("không gắn tòa → không có thu thực tế, không cảnh báo thu; thiếu ngày ký → null", () => {
    const cf = buildProjectCashflow(inputs, r, new Map([["2026-01", r.initialInvestment]]), null, "2026-03")!;
    expect(cf.rows[0].actualIn).toBeNull();
    expect(cf.warnings).toHaveLength(0);
    expect(buildProjectCashflow({ ...inputs, startDate: null }, r, new Map(), null, "2026-03")).toBeNull();
  });

  it("combineCashflows cộng lũy kế theo kỳ", () => {
    const a = buildProjectCashflow(inputs, r, new Map(), new Map(), "2026-02")!;
    const b = buildProjectCashflow({ ...inputs, startDate: "2026-02-01" }, r, new Map(), new Map(), "2026-02")!;
    const c = combineCashflows([a, b]);
    expect(c[0].period).toBe("2026-01");
    expect(c[0].planCum).toBe(a.rows[0].planCum);
    expect(c[1].planCum).toBe(a.rows[1].planCum + b.rows[0].planCum);
  });
});

describe("getCashflowOverview (CSDL demo)", () => {
  let db: DB;
  let admin: SessionUser, mgrAP: SessionUser, invAP: SessionUser, invBM: SessionUser;
  let gv: typeof buildings.$inferSelect;
  let projectId: string;
  const PERIOD = "2026-11";

  beforeAll(async () => {
    db = await setupTestDb();
    admin = await userByEmail(DEMO.admin);
    mgrAP = await userByEmail(DEMO.managerAP);
    invAP = await userByEmail(DEMO.investorAP);
    invBM = await userByEmail(DEMO.investorBM);
    [gv] = await db.select().from(buildings).where(eq(buildings.code, "GV01"));
    const [ap] = await db.select().from(investors).where(eq(investors.code, "AP"));
    const inputs = { ...sampleMasterLeaseInputs(), startDate: "2026-09-01" };
    projectId = await saveProject(admin, { meta: { name: "Dòng tiền thử GV01", status: "operating", investorId: ap.id, buildingId: gv.id }, inputs });
    await addExpense(admin, { projectId, category: "renovation", description: "Khảo sát trước ký", amount: "50tr", spentAt: "2026-08-20" });
    await addExpense(admin, { projectId, category: "furniture", description: "Nội thất", amount: "1.200.000.000", spentAt: "2026-09-10" });
    await addExpense(admin, { projectId, category: "furniture", description: "Nội thất đợt 2", amount: "300tr", spentAt: "2026-10-05" });
  }, 120_000);

  it("số kế hoạch khớp mô hình, số thực tế khớp chi + phiếu thu của tòa", async () => {
    const { items } = await getCashflowOverview(admin, { projectId }, PERIOD);
    expect(items).toHaveLength(1);
    const cf = items[0].cf!;
    const r = computeInvestment({ ...sampleMasterLeaseInputs(), startDate: "2026-09-01" });
    expect(cf.rows[0].period).toBe("2026-09");
    expect(cf.rows[0].planInvest).toBe(r.initialInvestment);
    expect(cf.rows[2].planCum).toBe(r.months[3].cumulative);
    // chi: 50tr (trước ký, gộp vào 09) + 1,2 tỷ ; 10: 300tr
    expect(cf.rows[0].actualInvest).toBe(1_250_000_000);
    expect(cf.rows[1].actualInvest).toBe(300_000_000);
    expect(cf.toDate.actualInvest).toBe(1_550_000_000);
    // thu: tổng phiếu thu của GV01 theo tháng thu (bỏ hóa đơn hủy)
    const pay = await db
      .select({ period: sql<string>`to_char(${payments.paidAt}, 'YYYY-MM')`, amount: sql<string>`sum(${payments.amount})` })
      .from(payments).innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .where(and(eq(payments.buildingId, gv.id), ne(invoices.status, "void")))
      .groupBy(sql`to_char(${payments.paidAt}, 'YYYY-MM')`);
    const byP = new Map(pay.map((p) => [p.period, Number(p.amount)]));
    for (const row of cf.rows.filter((x) => !x.future)) expect(row.actualIn).toBe(byP.get(row.period) ?? 0);
    const expectedCum = cf.rows.filter((x) => !x.future).reduce((s, x) => s + (x.actualIn ?? 0) - (x.actualInvest ?? 0), 0);
    expect(cf.toDate.actualCum).toBe(expectedCum);
    expect(cf.rows.find((x) => x.period === "2026-12")!.future).toBe(true);
  });

  it("phạm vi: quản lý & NĐT An Phát thấy (có tiền thu); NĐT Bình Minh không thấy", async () => {
    for (const u of [mgrAP, invAP]) {
      const o = await getCashflowOverview(u, {}, PERIOD);
      const it = o.items.find((i) => i.id === projectId);
      expect(it?.cf?.hasIncome).toBe(true);
    }
    const bm = await getCashflowOverview(invBM, {}, PERIOD);
    expect(bm.items.map((i) => i.id)).not.toContain(projectId);
    expect((await getCashflowOverview(invBM, { projectId }, PERIOD)).items).toHaveLength(0);
  });

  it("dự án mẫu MAU-03 (seed) có kế hoạch vs thực tế", async () => {
    const o = await getCashflowOverview(admin, {}, PERIOD);
    const demo = o.items.find((i) => i.code === "MAU-03");
    expect(demo?.cf).toBeTruthy();
    expect(demo!.cf!.toDate.actualInvest).toBeGreaterThan(0);
    const noDate = o.items.find((i) => i.code === "MAU-01");
    expect(noDate?.cf).toBeNull();
    expect(noDate?.reason).toMatch(/ngày ký/);
  });
});
