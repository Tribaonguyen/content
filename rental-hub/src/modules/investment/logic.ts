/**
 * Logic thuần của module Kế hoạch đầu tư (không CSDL): định dạng gọn, kết luận tự sinh, tô màu độ nhạy,
 * tổng hợp giải ngân theo hạng mục, so sánh kế hoạch với thực tế.
 */
import type { Tone } from "@/core/labels";
import { shiftPeriod } from "@/core/format";
import {
  EXPENSE_CATEGORIES, fmtPct, leaseRentForYear, steadyMonthProfitYear1,
  type InvestmentInputs, type InvestmentResult,
} from "./model";

export { fmtPct };

// ============================================================================
// Định dạng
// ============================================================================

/** 1626407989 → "1,63 tỷ"; 88496950 → "88,5 triệu"; 500000 → "500 nghìn". */
export function fmtMoneyShort(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const sign = n < 0 ? "−" : "";
  const a = Math.abs(n);
  // chỉ bỏ số 0 thừa SAU dấu thập phân ("1.60" → "1,6"; "400" giữ nguyên)
  const fmt = (v: number, d: number) => (d > 0 ? v.toFixed(d).replace(/\.?0+$/, "") : v.toFixed(0)).replace(".", ",");
  if (a >= 1e9) return `${sign}${fmt(a / 1e9, 2)} tỷ`;
  if (a >= 1e6) return `${sign}${fmt(a / 1e6, a >= 1e8 ? 0 : 1)} triệu`;
  if (a >= 1e3) return `${sign}${fmt(a / 1e3, 0)} nghìn`;
  return `${sign}${Math.round(a)} ₫`;
}

/** 21.18 → "21,2" */
export function fmtMonths(x: number | null | undefined, digits = 1): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  return x.toFixed(digits).replace(".", ",");
}

export function fmtMultiple(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  return `${x.toFixed(2).replace(".", ",")}x`;
}

/** "%"-input: 0.05 → "5"; 0.063 → "6,3" (để hiện trong ô nhập). */
export function pctToInput(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "";
  return String(Math.round(x * 100 * 1e6) / 1e6).replace(".", ",");
}

/** "6,3" / "6.3" / "6,3%" → 0.063; rỗng → null; sai → NaN */
export function parsePctInput(s: string): number | null {
  const t = s.trim().replace("%", "").replace(",", ".");
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v / 100 : Number.NaN;
}

/** "0,5" / "1.5" → số; rỗng → null */
export function parseDecimalInput(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : Number.NaN;
}

// ============================================================================
// Màu độ nhạy & kết luận
// ============================================================================

/** Xanh: hoàn vốn ≤ 1/2 thời hạn HĐ · Vàng: ≤ thời hạn HĐ · Đỏ: vượt thời hạn HĐ hoặc lỗ. */
export function paybackTone(paybackMonths: number | null, contractMonths: number): "green" | "amber" | "red" {
  if (paybackMonths === null || !Number.isFinite(paybackMonths)) return "red";
  if (paybackMonths <= contractMonths / 2) return "green";
  if (paybackMonths <= contractMonths) return "amber";
  return "red";
}

export type Conclusion = { verdict: { label: string; tone: Tone }; points: string[]; risks: string[] };

/** Kết luận nhanh bằng tiếng Việt, tự sinh từ số liệu. */
export function buildConclusions(inputs: InvestmentInputs, r: InvestmentResult): Conclusion {
  const N = inputs.contractMonths;
  const points: string[] = [];
  const risks: string[] = [];
  const rooms = r.totalRooms;

  // Đánh giá tổng quát
  let verdict: Conclusion["verdict"];
  if (r.paybackMonth === null) verdict = { label: "Không hoàn vốn trong thời hạn HĐ", tone: "red" };
  else {
    const ratio = r.paybackMonth / N;
    if (ratio <= 0.35 && (r.irrAnnual ?? 0) >= 0.4) verdict = { label: "Hấp dẫn", tone: "green" };
    else if (ratio <= 0.6) verdict = { label: "Chấp nhận được", tone: "amber" };
    else verdict = { label: "Rủi ro cao", tone: "red" };
  }

  // Vốn
  const extra = r.totalCapitalNeeded - r.initialInvestment;
  points.push(
    `Cần chuẩn bị ${fmtMoneyShort(r.totalCapitalNeeded)}: vốn ban đầu ${fmtMoneyShort(r.initialInvestment)}` +
      (extra > 1000 ? ` cộng ${fmtMoneyShort(extra)} bù lỗ giai đoạn đầu` : "") +
      (rooms > 0 ? `; bình quân ${fmtMoneyShort(r.initialInvestment / rooms)}/phòng (${rooms} phòng).` : "."),
  );
  // Hoàn vốn
  points.push(
    r.paybackMonth !== null
      ? `Hoàn vốn ở tháng ${r.paybackMonth} (${fmtPct(r.paybackMonth / N, 0)} thời hạn HĐ ${N} tháng).`
      : `Chưa hoàn vốn sau ${N} tháng HĐ — lũy kế cuối kỳ ${fmtMoneyShort(r.totalNetProfit)}.`,
  );
  // Lợi nhuận
  points.push(
    `Lợi nhuận ròng ổn định năm 1 khoảng ${fmtMoneyShort(r.stableMonthlyProfitYear1)}/tháng; tổng lợi nhuận ròng cả HĐ ${fmtMoneyShort(r.totalNetProfit)}` +
      ` — ROI ${fmtPct(r.roiAnnual)}/năm, IRR ${fmtPct(r.irrAnnual)}/năm, NPV (chiết khấu ${fmtPct(inputs.discountRate, 0)}/năm) ${fmtMoneyShort(r.npv)}.`,
  );
  // Hòa vốn
  const stable = inputs.revenue.stableOccupancy;
  if (r.breakEvenOccupancy !== null) {
    const margin = stable - r.breakEvenOccupancy;
    points.push(
      r.breakEvenOccupancy > 1
        ? `Kể cả lấp đầy 100% vẫn chưa hòa vốn hàng tháng (cần ${fmtPct(r.breakEvenOccupancy)}).`
        : `Lấp đầy hòa vốn ${fmtPct(r.breakEvenOccupancy)} so với mức ổn định ${fmtPct(stable, 0)} → biên an toàn ${fmtMonths(margin * 100)} điểm %.`,
    );
    if (r.breakEvenOccupancy <= 1 && margin < 0.15) {
      risks.push(`Biên an toàn lấp đầy mỏng (${fmtMonths(margin * 100)} điểm %): lấp đầy dưới ${fmtPct(r.breakEvenOccupancy)} là lỗ hàng tháng.`);
    }
  } else {
    risks.push("Mỗi phòng có khách không bù được chi phí biến đổi — xem lại giá phòng và chi phí theo phòng.");
  }
  // Nhà đầu tư
  for (const inv of r.profitSharing?.investors ?? []) {
    points.push(
      `${inv.name} góp ${fmtMoneyShort(inv.capital)} (${fmtPct(inv.capitalPct, 0)} vốn), ` +
        (inv.paybackMonth !== null ? `hoàn vốn tháng ${inv.paybackMonth}, ` : "chưa hoàn vốn trong HĐ, ") +
        `tổng nhận ${fmtMoneyShort(inv.totalReceived)} — bội số ${fmtMultiple(inv.multiple)}, IRR ${fmtPct(inv.irrAnnual)}.`,
    );
  }

  // Rủi ro
  if (r.paybackMonth !== null && r.paybackMonth / N > 0.5) {
    risks.push("Thời gian hoàn vốn chiếm hơn nửa thời hạn HĐ — rủi ro lớn nếu chủ nhà lấy lại nhà sớm hoặc không gia hạn.");
  }
  if (extra > 1000) risks.push(`Giai đoạn đầu lỗ hoạt động, cần thêm ${fmtMoneyShort(extra)} vốn lưu động ngoài vốn ban đầu.`);
  if (r.rentToRevenueYear1 !== null && r.rentToRevenueYear1 > 0.5) {
    risks.push(`Tiền thuê nhà chiếm ${fmtPct(r.rentToRevenueYear1, 0)} doanh thu tháng ổn định — chi phí cố định lớn, rất nhạy với lấp đầy.`);
  }
  const { lease } = inputs;
  if (lease.annualIncrease > 0) risks.push(`Giá thuê nhà tăng ${fmtPct(lease.annualIncrease)}/năm theo năm HĐ.`);
  else if (lease.steps.length) {
    const lastYear = Math.ceil(N / 12);
    const end = leaseRentForYear(lease, lastYear);
    risks.push(
      `Giá thuê nhà tăng theo lộ trình (${lease.steps.map((s) => `+${fmtPct(s.pct)} từ năm ${s.fromYear}`).join(", ")}) — năm ${lastYear} là ${fmtMoneyShort(end)}/tháng.`,
    );
  }
  const withOld = inputs.revenue.roomTypes.filter((t) => t.oldRent && t.oldRent > 0 && t.count > 0);
  if (withOld.length) {
    const newSum = withOld.reduce((s, t) => s + t.count * t.rent, 0);
    const oldSum = withOld.reduce((s, t) => s + t.count * (t.oldRent ?? 0), 0);
    const uplift = oldSum > 0 ? newSum / oldSum - 1 : 0;
    if (uplift > 0.25) risks.push(`Giá phòng kế hoạch cao hơn giá cũ ${fmtPct(uplift, 0)} — cần kiểm chứng với giá thị trường khu vực.`);
  }
  const w = inputs.revenue.wholeUnitLease;
  if (w && w.monthlyRent > 0) {
    const steadyRevenue = r.months.find((m) => m.month === (r.stableMonth ?? -1))?.revenue;
    if (steadyRevenue && w.monthlyRent / steadyRevenue > 0.15) {
      risks.push(`Mặt bằng cho thuê nguyên căn chiếm ${fmtPct(w.monthlyRent / steadyRevenue, 0)} doanh thu — mất khách mặt bằng ảnh hưởng lớn.`);
    }
  }
  if (lease.depositAmount > 0 && r.initialInvestment > 0 && lease.depositAmount / r.initialInvestment > 0.2) {
    risks.push(
      `Cọc ${fmtMoneyShort(lease.depositAmount)} (${fmtPct(lease.depositAmount / r.initialInvestment, 0)} vốn ban đầu) ` +
        (inputs.refundDeposit ? "chỉ thu về cuối HĐ — mất cọc nếu vi phạm HĐ." : "không được hoàn."),
    );
  }
  const stress = steadyMonthProfitYear1(inputs, Math.max(0, stable - 0.1), -0.1);
  risks.push(
    stress > 0
      ? `Kịch bản xấu (lấp đầy ${fmtPct(Math.max(0, stable - 0.1), 0)}, giá phòng −10%): hoàn vốn ước tính ${fmtMonths(r.initialInvestment / stress)} tháng.`
      : `Kịch bản xấu (lấp đầy ${fmtPct(Math.max(0, stable - 0.1), 0)}, giá phòng −10%): dự án lỗ hàng tháng.`,
  );
  return { verdict, points, risks };
}

// ============================================================================
// Giải ngân thực tế vs dự toán
// ============================================================================

export type ExpenseRow = { key: string; label: string; budget: number; spent: number; count: number; usedPct: number | null; over: boolean };

/** Dự toán theo hạng mục giải ngân (key khớp EXPENSE_CATEGORIES). */
export function budgetByCategory(r: InvestmentResult): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of r.capitalStructure) out[l.key] = l.amount;
  return out;
}

export function summarizeExpenses(
  budget: Record<string, number>,
  expenses: { category: string; amount: number }[],
): { rows: ExpenseRow[]; totalBudget: number; totalSpent: number; usedPct: number | null; overCount: number } {
  const spent = new Map<string, { amount: number; count: number }>();
  for (const e of expenses) {
    const s = spent.get(e.category) ?? { amount: 0, count: 0 };
    s.amount += e.amount;
    s.count += 1;
    spent.set(e.category, s);
  }
  const keys = Object.keys(EXPENSE_CATEGORIES);
  for (const k of spent.keys()) if (!keys.includes(k)) keys.push(k);
  const rows: ExpenseRow[] = keys
    .map((key) => {
      const b = budget[key] ?? 0;
      const s = spent.get(key) ?? { amount: 0, count: 0 };
      return { key, label: EXPENSE_CATEGORIES[key] ?? key, budget: b, spent: s.amount, count: s.count, usedPct: b > 0 ? s.amount / b : null, over: s.amount > b };
    })
    .filter((r) => r.budget > 0 || r.count > 0);
  const totalBudget = rows.reduce((s, r) => s + r.budget, 0);
  const totalSpent = rows.reduce((s, r) => s + r.spent, 0);
  return { rows, totalBudget, totalSpent, usedPct: totalBudget > 0 ? totalSpent / totalBudget : null, overCount: rows.filter((r) => r.over).length };
}

// ============================================================================
// Kế hoạch vs thực tế (tòa đang vận hành)
// ============================================================================

export type ActualPeriod = { period: string; invoiced: number; collected: number };
export type PlanActualRow = {
  period: string;
  month: number | null; // tháng kế hoạch tương ứng (null = không gắn ngày ký)
  planRevenue: number | null;
  planOccupancy: number | null;
  invoiced: number;
  collected: number;
  diff: number | null; // collected − planRevenue
};

/** Tháng kế hoạch m ↔ kỳ YYYY-MM: tháng 1 = tháng chứa ngày ký HĐ thuê nhà. */
export function periodOfPlanMonth(startDate: string, m: number): string {
  return shiftPeriod(startDate.slice(0, 7), m - 1);
}

export function planMonthOfPeriod(startDate: string, period: string): number {
  const [sy, sm] = startDate.slice(0, 7).split("-").map(Number);
  const [py, pm] = period.split("-").map(Number);
  return (py - sy) * 12 + (pm - sm) + 1;
}

export function comparePlanActual(
  inputs: InvestmentInputs,
  r: InvestmentResult,
  actual: ActualPeriod[],
  currentPeriod: string,
): { rows: PlanActualRow[]; currentPlanMonth: number | null; currentPlanOccupancy: number } {
  const byPeriod = new Map(actual.map((a) => [a.period, a]));
  const start = inputs.startDate ?? null;
  const N = inputs.contractMonths;
  if (!start) {
    const rows = [...actual]
      .sort((a, b) => a.period.localeCompare(b.period))
      .slice(-12)
      .map((a) => ({ period: a.period, month: null, planRevenue: null, planOccupancy: null, invoiced: a.invoiced, collected: a.collected, diff: null }));
    return { rows, currentPlanMonth: null, currentPlanOccupancy: inputs.revenue.stableOccupancy };
  }
  const cur = planMonthOfPeriod(start, currentPeriod);
  const last = Math.min(N, Math.max(1, cur));
  const first = Math.max(1, last - 11);
  const rows: PlanActualRow[] = [];
  for (let m = first; m <= last; m++) {
    const period = periodOfPlanMonth(start, m);
    const plan = r.months[m];
    const a = byPeriod.get(period) ?? { invoiced: 0, collected: 0 };
    rows.push({
      period, month: m, planRevenue: plan?.revenue ?? null, planOccupancy: plan?.occupancy ?? null,
      invoiced: a.invoiced, collected: a.collected, diff: plan ? a.collected - plan.revenue : null,
    });
  }
  const currentPlanMonth = cur >= 1 && cur <= N ? cur : null;
  return {
    rows,
    currentPlanMonth,
    currentPlanOccupancy: currentPlanMonth !== null ? r.months[currentPlanMonth].occupancy : inputs.revenue.stableOccupancy,
  };
}

// ============================================================================
// Mã dự án
// ============================================================================

/** Mã kế tiếp dạng DT-001, DT-002... */
export function nextProjectCode(existing: string[]): string {
  let max = 0;
  for (const c of existing) {
    const m = /^DT-(\d+)$/.exec(c);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `DT-${String(max + 1).padStart(3, "0")}`;
}
