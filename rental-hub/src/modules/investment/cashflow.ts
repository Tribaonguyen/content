/**
 * DÒNG TIỀN THEO THÁNG LỊCH — kế hoạch (từ mô hình) vs thực tế. Logic thuần (test được, không CSDL).
 *
 * Quy ước:
 *  - Tháng kế hoạch m ↔ kỳ lịch: m = 1 là tháng chứa ngày ký HĐ thuê nhà (inputs.startDate); dòng đầu tư tháng 0
 *    được gộp vào kỳ của tháng 1.
 *  - THỰC TẾ: chi = khoản giải ngân (investment_expenses, theo ngày chi); thu = tiền đã thu (payments, theo ngày thu)
 *    của tòa gắn với dự án. Chi vận hành thực tế (tiền thuê nhà, lương, điện nước chung...) CHƯA có trong hệ thống
 *    → để trống; ròng thực tế = thu − chi đầu tư.
 *  - Lệch > 10% so với kế hoạch (lũy kế tới hết tháng trước) → cảnh báo.
 */
import type { InvestmentInputs, InvestmentResult } from "./model";
import { periodOfPlanMonth } from "./logic";

export const DEVIATION_THRESHOLD = 0.1;

export type CashflowRow = {
  period: string; // YYYY-MM
  planMonth: number; // 1..N
  planIn: number; // doanh thu + thu hồi cuối HĐ
  planOut: number; // chi vận hành + tiền thuê nhà + vốn đầu tư (số dương)
  planInvest: number; // phần vốn đầu tư trong planOut
  planNet: number;
  planCum: number;
  /** null = kỳ tương lai (chưa có thực tế) */
  actualIn: number | null; // null cả khi dự án không gắn tòa
  actualInvest: number | null;
  actualNet: number | null;
  actualCum: number | null;
  future: boolean;
};

export type CashflowWarning = { kind: "invest_over" | "invest_under" | "income_low" | "income_high" | "breakeven_late"; message: string };

export type ProjectCashflow = {
  rows: CashflowRow[];
  /** Kỳ hòa vốn theo kế hoạch / thực tế (null = chưa/không) */
  planBreakEven: string | null;
  actualBreakEven: string | null;
  hasIncome: boolean;
  toDate: { planIn: number; actualIn: number; planInvest: number; actualInvest: number; planCum: number; actualCum: number };
  warnings: CashflowWarning[];
};

const pctText = (x: number) => `${Math.round(x * 100)}%`;

/**
 * @param expenses  tổng chi đầu tư theo kỳ YYYY-MM
 * @param receipts  tổng tiền thu theo kỳ YYYY-MM (null = dự án không gắn tòa / không có phạm vi tòa)
 * @param currentPeriod kỳ hiện tại YYYY-MM (kỳ này tính là "đang diễn ra")
 */
export function buildProjectCashflow(
  inputs: InvestmentInputs,
  r: InvestmentResult,
  expenses: Map<string, number>,
  receipts: Map<string, number> | null,
  currentPeriod: string,
): ProjectCashflow | null {
  const start = inputs.startDate;
  if (!start) return null;
  const N = inputs.contractMonths;
  const firstPeriod = periodOfPlanMonth(start, 1);
  // Chi trước ngày ký HĐ → gộp vào kỳ đầu
  const exp = new Map<string, number>();
  for (const [p, v] of expenses) {
    const key = p < firstPeriod ? firstPeriod : p;
    exp.set(key, (exp.get(key) ?? 0) + v);
  }
  const rows: CashflowRow[] = [];
  let planCum = 0;
  let actualCum = 0;
  for (let m = 1; m <= N; m++) {
    const period = periodOfPlanMonth(start, m);
    const months = m === 1 ? [r.months[0], r.months[1]] : [r.months[m]];
    let planIn = 0;
    let planOut = 0;
    let planInvest = 0;
    let planNet = 0;
    for (const x of months) {
      if (!x) continue;
      planIn += x.revenue + Math.max(0, x.investment);
      planOut += x.totalCost + Math.max(0, -x.investment);
      planInvest += Math.max(0, -x.investment);
      planNet += x.netCashFlow;
    }
    planCum += planNet;
    const future = period > currentPeriod;
    let actualIn: number | null = null;
    let actualInvest: number | null = null;
    let actualNet: number | null = null;
    let actualCumRow: number | null = null;
    if (!future) {
      actualInvest = exp.get(period) ?? 0;
      actualIn = receipts ? receipts.get(period) ?? 0 : null;
      actualNet = (actualIn ?? 0) - actualInvest;
      actualCum += actualNet;
      actualCumRow = actualCum;
    }
    rows.push({ period, planMonth: m, planIn, planOut, planInvest, planNet, planCum, actualIn, actualInvest, actualNet, actualCum: actualCumRow, future });
  }

  const planBreakEven = r.paybackMonth !== null ? periodOfPlanMonth(start, Math.max(1, r.paybackMonth)) : null;
  // Hòa vốn thực tế: kỳ đầu tiên lũy kế quay về ≥ 0 sau khi đã âm
  let wentNegative = false;
  let actualBreakEven: string | null = null;
  for (const row of rows) {
    if (row.actualCum === null) break;
    if (row.actualCum < 0) wentNegative = true;
    else if (wentNegative) { actualBreakEven = row.period; break; }
  }

  // So sánh lũy kế tới hết THÁNG TRƯỚC (kỳ hiện tại chưa chốt); riêng chi đầu tư tính cả kỳ hiện tại.
  const closed = rows.filter((x) => x.period < currentPeriod);
  const started = rows.filter((x) => !x.future);
  const sum = (xs: CashflowRow[], f: (x: CashflowRow) => number | null) => xs.reduce((s, x) => s + (f(x) ?? 0), 0);
  const toDate = {
    planIn: sum(closed, (x) => x.planIn),
    actualIn: sum(closed, (x) => x.actualIn),
    planInvest: sum(started, (x) => x.planInvest),
    actualInvest: sum(started, (x) => x.actualInvest),
    planCum: started.length ? started[started.length - 1].planCum : 0,
    actualCum: started.length ? started[started.length - 1].actualCum ?? 0 : 0,
  };

  const warnings: CashflowWarning[] = [];
  if (toDate.planInvest > 0 && started.length > 0) {
    const d = (toDate.actualInvest - toDate.planInvest) / toDate.planInvest;
    if (d > DEVIATION_THRESHOLD) warnings.push({ kind: "invest_over", message: `Chi đầu tư vượt dự toán ${pctText(d)}` });
    // Chi thấp hơn nhiều chỉ cảnh báo khi đã qua ≥ 2 tháng (thường giải ngân dần trong tháng đầu)
    else if (d < -DEVIATION_THRESHOLD && started.length >= 3) warnings.push({ kind: "invest_under", message: `Chi đầu tư mới đạt ${pctText(toDate.actualInvest / toDate.planInvest)} dự toán — kiểm tra khoản chi chưa ghi` });
  }
  if (receipts && toDate.planIn > 0) {
    const d = (toDate.actualIn - toDate.planIn) / toDate.planIn;
    if (d < -DEVIATION_THRESHOLD) warnings.push({ kind: "income_low", message: `Tiền thu thấp hơn kế hoạch ${pctText(-d)}` });
    else if (d > DEVIATION_THRESHOLD) warnings.push({ kind: "income_high", message: `Tiền thu cao hơn kế hoạch ${pctText(d)}` });
  }
  if (planBreakEven && planBreakEven < currentPeriod && !actualBreakEven && receipts) {
    warnings.push({ kind: "breakeven_late", message: `Chưa hòa vốn dù kế hoạch hòa vốn kỳ ${planBreakEven.slice(5)}/${planBreakEven.slice(0, 4)}` });
  }
  return { rows, planBreakEven, actualBreakEven, hasIncome: receipts !== null, toDate, warnings };
}

/** Cộng dồn nhiều dự án theo kỳ (cho biểu đồ tổng). Kỳ không có ở dự án nào được bỏ qua. */
export function combineCashflows(list: ProjectCashflow[]): { period: string; planCum: number; actualCum: number | null }[] {
  const periods = [...new Set(list.flatMap((c) => c.rows.map((r) => r.period)))].sort();
  const out: { period: string; planCum: number; actualCum: number | null }[] = [];
  for (const period of periods) {
    let plan = 0;
    let actual = 0;
    let anyActual = false;
    for (const c of list) {
      // lũy kế của dự án tại kỳ này = dòng cuối có period ≤ kỳ
      let last: CashflowRow | undefined;
      for (const r of c.rows) {
        if (r.period <= period) last = r;
        else break;
      }
      if (!last) continue;
      plan += last.planCum;
      if (last.actualCum !== null) { actual += last.actualCum; anyActual = true; }
    }
    out.push({ period, planCum: plan, actualCum: anyActual ? actual : null });
  }
  return out;
}
