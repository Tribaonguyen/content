/**
 * Dữ liệu mẫu module Kế hoạch đầu tư. Lead gọi từ seed chung:
 *   await seedInvestmentDemo(db, { adminId: admin.id, investorId: ap.id });
 * Idempotent theo mã dự án (MAU-01, MAU-02 — tách khỏi dãy mã tự sinh DT-xxx) — chạy lại không tạo trùng.
 * Không dùng địa chỉ thật.
 */
import type { DB } from "@/db/client";
import { investmentProjects } from "@/db/schema/investment";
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
}
