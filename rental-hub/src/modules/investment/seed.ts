/**
 * Dữ liệu mẫu module Kế hoạch đầu tư. Lead gọi từ seed chung:
 *   await seedInvestmentDemo(db, { adminId: admin.id, investorId: ap.id });
 * Idempotent theo mã dự án (MAU-01, MAU-02 — tách khỏi dãy mã tự sinh DT-xxx) — chạy lại không tạo trùng.
 * Không dùng địa chỉ thật.
 */
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { buildings, rooms } from "@/db/schema/core";
import { investmentExpenses, investmentProjects } from "@/db/schema/investment";
import { computeInvestment, sampleMasterLeaseInputs, summarize, type InvestmentInputs } from "./model";

const ADDRESS = "Đường số 20, TP. Thủ Đức (mẫu)";

/** Phương án thận trọng: lấp đầy ổn định 85%, giá phòng −10% (làm tròn 10.000đ). */
export function conservativeInputs(): InvestmentInputs {
  const i = sampleMasterLeaseInputs();
  i.revenue.stableOccupancy = 0.85;
  i.revenue.occupancyRamp = i.revenue.occupancyRamp.map((o) => Math.min(o, 0.85));
  i.revenue.roomTypes = i.revenue.roomTypes.map((t) => ({ ...t, rent: Math.round((t.rent * 0.9) / 10_000) * 10_000 }));
  return i;
}

export async function seedInvestmentDemo(db: DB, ctx: { adminId: string; investorId: string }) {
  const base = sampleMasterLeaseInputs();
  const safe = conservativeInputs();
  const now = new Date();
  const rows = [
    {
      code: "MAU-01",
      name: "Dự án mẫu 51 phòng — thuê nhà 6 tầng",
      status: "evaluating",
      inputs: base,
      scaleNote: "Nhà 6 tầng, 51 studio (34 có cửa sổ, 17 không cửa sổ) + mặt bằng tầng trệt cho thuê nguyên căn",
      note: "Số liệu lấy từ mô hình Excel mẫu (thuê nhà → cải tạo → cho thuê lại).",
    },
    {
      code: "MAU-02",
      name: "Dự án mẫu 51 phòng — phương án thận trọng",
      status: "draft",
      inputs: safe,
      scaleNote: "Như phương án gốc",
      note: "Phương án thận trọng: lấp đầy ổn định 85%, giá phòng giảm 10% so với phương án gốc.",
    },
  ];
  for (const r of rows) {
    const summary = summarize(computeInvestment(r.inputs), r.inputs, now);
    await db
      .insert(investmentProjects)
      .values({
        code: r.code, name: r.name, model: "master_lease", status: r.status, investorId: ctx.investorId,
        address: ADDRESS, districtOld: "Thủ Đức", marketZone: "Thủ Đức – Làng Đại học", scaleNote: r.scaleNote, note: r.note,
        inputs: r.inputs as unknown as Record<string, unknown>, summary: summary as unknown as Record<string, unknown>,
        createdBy: ctx.adminId,
      })
      .onConflictDoNothing({ target: investmentProjects.code });
  }
  await seedOperatingDemo(db, ctx, now);
}

/**
 * Dự án mẫu ĐANG VẬN HÀNH (MAU-03) gắn tòa đầu tiên của CĐT: quy mô theo số phòng thật của tòa, ký HĐ 01/06/2026,
 * có vài khoản giải ngân — để trang Dòng tiền có kế hoạch vs thực tế (tiền thu lấy từ phiếu thu của tòa).
 */
async function seedOperatingDemo(db: DB, ctx: { adminId: string; investorId: string }, now: Date) {
  const [b] = await db.select({ id: buildings.id, name: buildings.name }).from(buildings)
    .where(and(eq(buildings.investorId, ctx.investorId), isNull(buildings.archivedAt))).orderBy(asc(buildings.code)).limit(1);
  if (!b) return;
  const [st] = await db.select({ n: sql<number>`count(*)::int`, avg: sql<string>`coalesce(avg(${rooms.listPrice}), 0)` })
    .from(rooms).where(and(eq(rooms.buildingId, b.id), isNull(rooms.archivedAt)));
  const n = Math.max(1, Number(st?.n ?? 0));
  const rent = Math.round(Number(st?.avg ?? 0) / 10_000) * 10_000 || 4_000_000;
  const inputs = operatingInputs(n, rent);
  const summary = summarize(computeInvestment(inputs), inputs, now);
  const [row] = await db.insert(investmentProjects).values({
    code: "MAU-03", name: `Dự án mẫu vận hành — ${b.name}`, model: "master_lease", status: "operating",
    investorId: ctx.investorId, buildingId: b.id, address: ADDRESS, scaleNote: `${n} phòng`,
    note: "Dự án mẫu để minh họa kế hoạch vs thực tế dòng tiền.",
    inputs: inputs as unknown as Record<string, unknown>, summary: summary as unknown as Record<string, unknown>, createdBy: ctx.adminId,
  }).onConflictDoNothing({ target: investmentProjects.code }).returning({ id: investmentProjects.id });
  if (!row) return; // đã có
  const spend = [
    { category: "renovation", description: "Sơn sửa, chống thấm (mẫu)", amount: Math.round(n * 9_000_000), spentAt: "2026-06-05" },
    { category: "furniture", description: "Nội thất đợt 1 (mẫu)", amount: Math.round(n * 14_000_000), spentAt: "2026-06-15" },
    { category: "electrical", description: "Điện nước, máy lạnh (mẫu)", amount: Math.round(n * 6_000_000), spentAt: "2026-06-25" },
    { category: "deposit", description: "Cọc thuê nhà (mẫu)", amount: inputs.lease.depositAmount, spentAt: "2026-06-01" },
  ];
  await db.insert(investmentExpenses).values(spend.map((e) => ({ ...e, projectId: row.id, createdBy: ctx.adminId })));
}

/** Thông số gọn cho tòa n phòng giá trung bình `rent`. */
export function operatingInputs(n: number, rent: number): InvestmentInputs {
  const i = sampleMasterLeaseInputs();
  const quick: Record<string, number> = {
    renovation: n * 8_000_000, furniture: n * 15_000_000, electrical: n * 6_000_000, common: 10_000_000,
    exterior: 0, marketing: 3_000_000, security: 10_000_000, legal: 0,
  };
  i.startDate = "2026-06-01";
  i.contractMonths = 60;
  i.lease = { ...i.lease, monthlyRentYear1: Math.round((n * rent * 0.45) / 1_000_000) * 1_000_000, depositAmount: Math.round((n * rent * 0.9) / 1_000_000) * 1_000_000, signingCost: 10_000_000, steps: [] };
  i.capex.categories = i.capex.categories.map((c) => ({ ...c, quickEstimate: quick[c.key] ?? 0 }));
  i.revenue.roomTypes = [{ name: "Phòng", type: "studio", count: n, rent, oldRent: null }];
  i.revenue.wholeUnitLease = null;
  i.revenue.occupancyRamp = [0.5, 0.75, 0.9];
  i.revenue.stableOccupancy = 0.9;
  i.revenue.otherIncomePerOccupiedRoom = [{ name: "Dịch vụ", amount: 150_000 }];
  i.opex.perOccupiedRoom = [];
  return i;
}
