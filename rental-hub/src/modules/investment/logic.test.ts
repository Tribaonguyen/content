import { describe, expect, it } from "vitest";
import { computeInvestment, sampleMasterLeaseInputs } from "./model";
import {
  buildConclusions, budgetByCategory, comparePlanActual, fmtMoneyShort, fmtMonths, nextProjectCode, parseDecimalInput,
  parsePctInput, paybackTone, pctToInput, periodOfPlanMonth, planMonthOfPeriod, summarizeExpenses,
} from "./logic";

describe("định dạng", () => {
  it("fmtMoneyShort giữ số 0 phần nguyên, bỏ 0 thừa phần thập phân", () => {
    expect(fmtMoneyShort(400_000_000)).toBe("400 triệu");
    expect(fmtMoneyShort(170_080_000)).toBe("170 triệu");
    expect(fmtMoneyShort(88_496_950)).toBe("88,5 triệu");
    expect(fmtMoneyShort(10_000_000)).toBe("10 triệu");
    expect(fmtMoneyShort(1_626_407_989)).toBe("1,63 tỷ");
    expect(fmtMoneyShort(2_000_000_000)).toBe("2 tỷ");
    expect(fmtMoneyShort(1_600_000_000)).toBe("1,6 tỷ");
    expect(fmtMoneyShort(-461_339_514)).toBe("−461 triệu");
    expect(fmtMoneyShort(500_000)).toBe("500 nghìn");
    expect(fmtMoneyShort(null)).toBe("—");
  });
  it("tháng, %, số thập phân", () => {
    expect(fmtMonths(21.18)).toBe("21,2");
    expect(pctToInput(0.063)).toBe("6,3");
    expect(pctToInput(0.05)).toBe("5");
    expect(parsePctInput("6,3")).toBeCloseTo(0.063, 10);
    expect(parsePctInput("5%")).toBeCloseTo(0.05, 10);
    expect(parsePctInput("")).toBeNull();
    expect(parsePctInput("abc")).toBeNaN();
    expect(parseDecimalInput("0,5")).toBe(0.5);
  });
});

describe("đánh giá", () => {
  it("màu độ nhạy theo thời hạn HĐ", () => {
    expect(paybackTone(30.5, 72)).toBe("green");
    expect(paybackTone(54.4, 72)).toBe("amber");
    expect(paybackTone(109.2, 72)).toBe("red");
    expect(paybackTone(null, 72)).toBe("red");
  });
  it("kết luận nhanh của dự án mẫu", () => {
    const i = sampleMasterLeaseInputs();
    const c = buildConclusions(i, computeInvestment(i));
    expect(c.verdict.label).toBe("Hấp dẫn");
    expect(c.points.join(" ")).toContain("Hoàn vốn ở tháng 17");
    expect(c.points.join(" ")).toContain("57,3%");
    expect(c.risks.join(" ")).toContain("Cọc 400 triệu");
    expect(c.risks.join(" ")).toContain("năm 6 là 170 triệu/tháng");
  });
  it("dự án lỗ → rủi ro cao", () => {
    const i = sampleMasterLeaseInputs();
    i.revenue.occupancyRamp = [];
    i.revenue.stableOccupancy = 0.4;
    const c = buildConclusions(i, computeInvestment(i));
    expect(c.verdict.tone).toBe("red");
    expect(c.risks.some((x) => x.includes("lỗ hàng tháng"))).toBe(true);
  });
});

describe("giải ngân & kế hoạch vs thực tế", () => {
  const i = sampleMasterLeaseInputs();
  const r = computeInvestment(i);
  it("dự toán theo hạng mục khớp cơ cấu vốn", () => {
    const b = budgetByCategory(r);
    expect(b.furniture).toBe(533_459_990);
    expect(b.contingency).toBe(47_447_999);
    expect(b.deposit).toBe(400_000_000);
    const s = summarizeExpenses(b, [{ category: "other", amount: 5_000_000 }]);
    const other = s.rows.find((x) => x.key === "other")!;
    expect(other.budget).toBe(0);
    expect(other.over).toBe(true);
    expect(other.usedPct).toBeNull();
    expect(s.rows.some((x) => x.key === "legal")).toBe(false); // dự toán 0 & chưa chi → ẩn
  });
  it("ghép tháng kế hoạch ↔ kỳ", () => {
    expect(periodOfPlanMonth("2026-01-15", 1)).toBe("2026-01");
    expect(periodOfPlanMonth("2026-01-15", 13)).toBe("2027-01");
    expect(planMonthOfPeriod("2026-01-15", "2026-11")).toBe(11);
    const withStart = { ...i, startDate: "2026-01-01" };
    const cmp = comparePlanActual(withStart, r, [{ period: "2026-11", invoiced: 300_000_000, collected: 250_000_000 }], "2026-11");
    expect(cmp.currentPlanMonth).toBe(11);
    expect(cmp.rows).toHaveLength(11);
    const nov = cmp.rows.at(-1)!;
    expect(nov.period).toBe("2026-11");
    expect(nov.planRevenue).toBe(292_592_500);
    expect(nov.diff).toBe(250_000_000 - 292_592_500);
    const noStart = comparePlanActual(i, r, [{ period: "2026-10", invoiced: 1, collected: 1 }], "2026-11");
    expect(noStart.rows[0].planRevenue).toBeNull();
  });
  it("mã dự án kế tiếp", () => {
    expect(nextProjectCode([])).toBe("DT-001");
    expect(nextProjectCode(["DT-009", "MAU-01", "DT-002"])).toBe("DT-010");
  });
});
