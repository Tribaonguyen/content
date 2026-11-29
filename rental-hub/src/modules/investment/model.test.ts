/**
 * BÀI KIỂM TRA CHUẨN — số lấy từ file Excel thật của Co-Founder (dự án 51 phòng, thuê nhà 6 tầng).
 * Tiền: sai lệch ≤ 2 ₫ (làm tròn). Tỷ lệ: sai lệch ≤ 0,1 điểm %.
 */
import { describe, expect, it } from "vitest";
import {
  InvestmentInputsSchema, blankInputs, computeInvestment, irr, leaseRentForMonth, leaseRentForYear, npvOf, parseInputs,
  sampleMasterLeaseInputs, summarize, type InvestmentInputs,
} from "./model";

const money = (actual: number | null | undefined, expected: number) => {
  expect(actual).not.toBeNull();
  expect(Math.abs((actual as number) - expected)).toBeLessThanOrEqual(2);
};
/** expected tính bằng % (vd 68.9) — sai lệch ≤ 0,1 điểm */
const pct = (actual: number | null | undefined, expectedPct: number) => {
  expect(actual).not.toBeNull();
  expect(Math.abs((actual as number) * 100 - expectedPct)).toBeLessThanOrEqual(0.1);
};
const months1 = (x: number | null, expected: number) => {
  expect(x).not.toBeNull();
  expect(Math.round((x as number) * 10) / 10).toBeCloseTo(expected, 5);
};

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const sample = () => sampleMasterLeaseInputs();

describe("Bài kiểm tra chuẩn — mô hình mẫu 51 phòng", () => {
  const inputs = sample();
  const r = computeInvestment(inputs);
  const m = (k: number) => r.months[k];

  it("đầu vào mẫu hợp lệ theo schema", () => {
    expect(InvestmentInputsSchema.safeParse(inputs).success).toBe(true);
    expect(r.totalRooms).toBe(51);
  });

  it("vốn: capex + dự phòng 996.407.989; tổng vốn cần chuẩn bị 1.626.407.989", () => {
    money(r.capex.total, 996_407_989);
    money(r.initialInvestment, 1_626_407_989);
    money(r.totalCapitalNeeded, 1_626_407_989);
  });

  it("tháng 1: lấp đầy 32,5%, tiền phòng, thu khác, chi % DT, lợi nhuận", () => {
    pct(m(1).occupancy, 32.5);
    money(m(1).roomRevenue, 74_035_000);
    money(m(1).otherIncome, 49_088_750);
    money(m(1).percentCost, 7_387_425);
    money(m(1).leaseRent, 0); // tháng miễn phí
    money(m(1).operatingProfit, 101_946_325);
  });

  it("tháng 2: tiền thuê nhà 0 (đã trả trước), lợi nhuận 178.152.650", () => {
    money(m(2).leaseRent, 0);
    money(m(2).operatingProfit, 178_152_650);
  });

  it("tháng 3: doanh thu 292.592.500, chi 204.095.550, lợi nhuận 88.496.950", () => {
    money(m(3).revenue, 292_592_500);
    money(m(3).totalCost, 204_095_550);
    money(m(3).operatingProfit, 88_496_950);
  });

  it("tháng 13: giá phòng tăng 5% → tiền phòng 227.230.500, LN 98.668.220", () => {
    money(m(13).roomRevenue, 227_230_500);
    money(m(13).operatingProfit, 98_668_220);
  });

  it("tháng 25: tiền thuê nhà 170.080.000 (bước +6,3% từ năm 3), LN 99.268.054", () => {
    money(m(25).leaseRent, 170_080_000);
    money(m(25).operatingProfit, 99_268_054);
  });

  it("chỉ số chính: hoàn vốn T17, LN ổn định, tổng LN, ROI, IRR, NPV, lấp đầy hòa vốn", () => {
    expect(r.paybackMonth).toBe(17);
    money(r.stableMonthlyProfitYear1, 88_496_950);
    money(r.totalNetProfit, 6_722_190_701);
    pct(r.roiAnnual, 68.9);
    pct(r.irrAnnual, 104.8);
    money(r.npv, 4_192_900_402);
    pct(r.breakEvenOccupancy, 57.3);
  });

  it("bảng theo năm khớp sheet", () => {
    const exp = [
      [3_260_296_250, 1_600_000_000, 495_227_775, 1_165_068_475],
      [3_640_956_000, 1_920_000_000, 536_937_360, 1_184_018_640],
      [3_777_294_300, 2_040_960_000, 545_117_658, 1_191_216_642],
      [3_920_449_515, 2_040_960_000, 553_706_971, 1_325_782_544],
      [4_070_762_491, 2_040_960_000, 562_725_749, 1_467_076_741],
      [4_228_591_115, 2_040_960_000, 572_195_467, 1_615_435_648],
    ];
    expect(r.years).toHaveLength(6);
    exp.forEach(([rev, rent, opex, op], i) => {
      const y = r.years[i];
      money(y.revenue, rev);
      money(y.leaseRent, rent);
      money(y.opex, opex);
      money(y.operatingProfit, op);
    });
    money(r.years[0].netCashFlow, -461_339_514);
    money(r.years[5].investment, 400_000_000);
    money(r.years[5].netCashFlow, 2_015_435_648);
    money(r.years[5].cumulative, 6_722_190_701);
  });

  it("độ nhạy (tháng hoàn vốn ước tính nhanh)", () => {
    const cell = (occ: number, pd: number) => {
      const c = r.sensitivity.cells.flat().find((x) => Math.abs(x.occupancy - occ) < 1e-9 && Math.abs(x.priceDelta - pd) < 1e-9);
      expect(c).toBeDefined();
      return c!.paybackMonths;
    };
    months1(cell(0.9, 0), 21.2);
    months1(cell(0.8, 0), 30.5);
    months1(cell(0.7, 0), 54.4);
    months1(cell(0.6, 0), 253.0);
    months1(cell(1, 0.2), 11.4);
    months1(cell(0.7, -0.1), 109.2);
    expect(cell(0.6, -0.2)).toBeNull(); // Lỗ
  });

  it("chia lợi nhuận NĐT 1 (góp 100%, GĐ1 80%, GĐ2 50%)", () => {
    const ps = r.profitSharing!;
    expect(ps).not.toBeNull();
    const inv = ps.investors[0];
    money(inv.capital, 1_626_407_989);
    money(inv.totalReceived, 4_990_224_082);
    money(inv.netProfit, 3_363_816_093);
    expect(Math.round(inv.multiple! * 100) / 100).toBe(3.07);
    pct(inv.roiAnnual, 34.5);
    pct(inv.irrAnnual, 61.3);
    expect(inv.paybackMonth).toBe(21);
    expect(inv.phase1).toMatchObject({ fromMonth: 1, toMonth: 21 });
    money(inv.phase1.amount, 1_642_465_964);
    expect(inv.phase2).toMatchObject({ fromMonth: 22, toMonth: 72 });
    money(inv.phase2!.amount, 3_347_758_118);
    const yr = (i: number) => [inv.byYear[i], ps.operator.byYear[i]];
    money(yr(0)[0], 932_054_780); money(yr(0)[1], 233_013_695);
    money(yr(1)[0], 858_413_514); money(yr(1)[1], 325_605_126);
    money(yr(2)[0], 595_608_321); money(yr(2)[1], 595_608_321);
    money(yr(5)[0], 1_207_717_824); money(yr(5)[1], 807_717_824);
    // Tổng chia = tổng LN hoạt động + hoàn cọc
    const opTotal = r.years.reduce((s, y) => s + y.operatingProfit, 0);
    money(inv.totalReceived + ps.operator.totalReceived, opTotal + 400_000_000);
  });

  it("summary lưu đủ chỉ số", () => {
    const s = summarize(r, inputs, new Date("2026-11-29T00:00:00Z"));
    expect(s).toMatchObject({ totalRooms: 51, contractMonths: 72, paybackMonth: 17 });
    money(s.totalCapitalNeeded, 1_626_407_989);
  });
});

describe("Hàm tài chính", () => {
  it("IRR: dòng tiền đơn giản", () => {
    expect(irr([-100, 110])).toBeCloseTo(0.1, 10);
    expect(irr([-1000, 0, 0, 1331])).toBeCloseTo(0.1, 8);
    expect(irr([100, 100])).toBeNull(); // không đổi dấu
  });
  it("IRR: bisection dự phòng vẫn ra nghiệm khi Newton đoán xa", () => {
    const flows = [-1000, 3000, 100];
    const r0 = irr(flows, 50);
    expect(r0).not.toBeNull();
    expect(Math.abs(npvOf(r0!, flows))).toBeLessThan(1e-3);
  });
  it("giá thuê nhà: tăng đều theo năm HĐ và theo lộ trình cộng dồn", () => {
    const lease = { ...sample().lease, annualIncrease: 0.05, steps: [] };
    expect(leaseRentForYear(lease, 1)).toBe(160_000_000);
    expect(leaseRentForYear(lease, 3)).toBeCloseTo(160_000_000 * 1.05 ** 2, 4);
    const stepped = { ...sample().lease, steps: [{ fromYear: 3, pct: 0.1 }, { fromYear: 5, pct: 0.1 }] };
    expect(leaseRentForYear(stepped, 2)).toBe(160_000_000);
    expect(leaseRentForYear(stepped, 4)).toBeCloseTo(176_000_000, 4);
    expect(leaseRentForYear(stepped, 5)).toBeCloseTo(193_600_000, 4);
    // miễn 1 + trả trước 1: tháng 1, 2 = 0; tháng 3 trả
    expect(leaseRentForMonth(sample().lease, 1)).toBe(0);
    expect(leaseRentForMonth(sample().lease, 2)).toBe(0);
    expect(leaseRentForMonth(sample().lease, 3)).toBe(160_000_000);
  });
});

describe("Trường hợp biên", () => {
  it("không cải tạo: tháng 1 hoạt động trọn tháng theo ramp[0]", () => {
    const i = sample();
    i.lease.renovationMonths = 0;
    const r = computeInvestment(i);
    expect(r.months[1].operatingRatio).toBe(1);
    expect(r.months[1].businessMonth).toBe(1);
    pct(r.months[1].occupancy, 65);
    pct(r.months[3].occupancy, 95);
    money(r.months[1].roomRevenue, 227_800_000 * 0.65);
  });

  it("cải tạo 1,5 tháng: tháng 1 đóng cửa, tháng 2 hoạt động nửa tháng (KD tháng 1), tháng 3 KD tháng 2", () => {
    const i = sample();
    i.lease.renovationMonths = 1.5;
    const r = computeInvestment(i);
    expect(r.months[1].operatingRatio).toBe(0);
    expect(r.months[1].roomRevenue).toBe(0);
    money(r.months[1].wholeUnitIncome, 35_000_000); // mặt bằng vẫn thu kể cả lúc cải tạo
    expect(r.months[2].operatingRatio).toBe(0.5);
    expect(r.months[2].businessMonth).toBe(1);
    pct(r.months[2].occupancy, 32.5);
    expect(r.months[3].businessMonth).toBe(2);
    pct(r.months[3].occupancy, 65);
    pct(r.months[4].occupancy, 95);
    // tăng giá phòng theo 12 tháng KINH DOANH: tháng 13 = KD 12 (chưa tăng), tháng 14 = KD 13 (tăng)
    expect(r.months[13].businessMonth).toBe(12);
    money(r.months[13].roomRevenue, 227_800_000 * 0.95);
    money(r.months[14].roomRevenue, 227_800_000 * 1.05 * 0.95);
    // Tiền thuê nhà tăng theo NĂM HĐ: tháng 25 là năm 3
    money(r.months[25].leaseRent, 170_080_000);
    expect(r.paybackMonth).toBeGreaterThan(17);
  });

  it("HĐ 120 tháng: 10 năm, hoàn cọc ở tháng 120", () => {
    const i = sample();
    i.contractMonths = 120;
    const r = computeInvestment(i);
    expect(r.months).toHaveLength(121);
    expect(r.years).toHaveLength(10);
    money(r.months[120].investment, 400_000_000);
    expect(r.months[72].investment).toBe(0);
    expect(r.totalNetProfit).toBeGreaterThan(6_722_190_701);
    expect(r.profitSharing!.investors[0].phase2!.toMonth).toBe(120);
  });

  it("HĐ lẻ (30 tháng): năm cuối chỉ có 6 tháng", () => {
    const i = sample();
    i.contractMonths = 30;
    const r = computeInvestment(i);
    expect(r.years).toHaveLength(3);
    money(r.years[2].leaseRent, 6 * 170_080_000);
    money(r.years[2].investment, 400_000_000);
  });

  it("tăng giá thuê nhà đều 5%/năm (bỏ qua steps)", () => {
    const i = sample();
    i.lease.annualIncrease = 0.05;
    const r = computeInvestment(i);
    money(r.months[13].leaseRent, 168_000_000);
    money(r.months[25].leaseRent, 176_400_000);
    money(r.years[1].leaseRent, 12 * 168_000_000);
    expect(r.totalNetProfit).toBeLessThan(6_722_190_701);
  });

  it("không hoàn cọc: tổng LN giảm đúng 400 triệu, tháng cuối không có thu hồi", () => {
    const i = sample();
    i.refundDeposit = false;
    const r = computeInvestment(i);
    expect(r.months[72].investment).toBe(0);
    money(r.totalNetProfit, 6_722_190_701 - 400_000_000);
    money(r.profitSharing!.investors[0].totalReceived, 4_990_224_082 - 400_000_000);
  });

  it("giá trị thu hồi cuối HĐ cộng vào tháng N", () => {
    const i = sample();
    i.salvageValue = 100_000_000;
    const r = computeInvestment(i);
    money(r.months[72].investment, 500_000_000);
    money(r.totalNetProfit, 6_822_190_701);
  });

  it("lấp đầy thấp gây lỗ giai đoạn đầu: tổng vốn cần > vốn ban đầu", () => {
    const i = sample();
    i.revenue.occupancyRamp = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6];
    i.revenue.stableOccupancy = 0.8;
    i.revenue.wholeUnitLease = null;
    const r = computeInvestment(i);
    expect(r.months[3].operatingProfit).toBeLessThan(0);
    expect(r.totalCapitalNeeded).toBeGreaterThan(r.initialInvestment);
    const minCum = Math.min(...r.months.map((x) => x.cumulative));
    money(r.totalCapitalNeeded, -minCum);
    // vốn NĐT = % × tổng vốn cần (gồm bù lỗ)
    money(r.profitSharing!.investors[0].capital, r.totalCapitalNeeded);
  });

  it("lỗ toàn kỳ: không hoàn vốn, IRR null hoặc âm, độ nhạy 60% là Lỗ", () => {
    const i = sample();
    i.revenue.occupancyRamp = [];
    i.revenue.stableOccupancy = 0.4;
    const r = computeInvestment(i);
    expect(r.paybackMonth).toBeNull();
    expect(r.totalNetProfit).toBeLessThan(0);
    expect(r.irrAnnual === null || r.irrAnnual < 0).toBe(true);
    expect(r.profitSharing!.investors[0].phase2).toBeNull();
  });

  it("2 nhà đầu tư + nhà vận hành: tổng chia = tổng LN dương + thu hồi", () => {
    const i = sample();
    i.profitSharing = {
      investors: [
        { name: "A", capitalPct: 0.5, phase1Pct: 0.8, phase2Pct: 0.5 },
        { name: "B", capitalPct: 0.3, phase1Pct: 0.7, phase2Pct: 0.4 },
      ],
    };
    const r = computeInvestment(i);
    const ps = r.profitSharing!;
    expect(ps.operator.capitalPct).toBeCloseTo(0.2, 10);
    const distributed = ps.investors.reduce((s, x) => s + x.totalReceived, 0) + ps.operator.totalReceived;
    const positive = r.months.slice(1).reduce((s, x) => s + Math.max(0, x.operatingProfit), 0);
    expect(Math.abs(distributed - (positive + 400_000_000))).toBeLessThanOrEqual(5);
    money(ps.investors[0].capital, r.totalCapitalNeeded * 0.5);
  });

  it("ước tính nhanh rỗng → dùng tổng chi tiết; dự phòng tính trên tổng 1–8", () => {
    const i = sample();
    i.capex.categories = i.capex.categories.map((c) =>
      c.key === "furniture"
        ? { key: c.key, quickEstimate: null, items: [{ name: "Giường", unit: "cái", qty: 51, unitPrice: 3_000_000, note: "" }, { name: "Tủ", unit: "cái", qty: 51, unitPrice: 2_000_000, note: "" }] }
        : c,
    );
    const r = computeInvestment(i);
    const f = r.capex.categories.find((c) => c.key === "furniture")!;
    expect(f.fromQuickEstimate).toBe(false);
    expect(f.amount).toBe(255_000_000);
    money(r.capex.total, Math.round((948_959_990 - 533_459_990 + 255_000_000) * 1.05));
  });

  it("schema: chặn dữ liệu sai, chấp nhận thiếu mảng tuỳ chọn", () => {
    const bad = clone(sample()) as InvestmentInputs;
    bad.contractMonths = 121;
    expect(InvestmentInputsSchema.safeParse(bad).success).toBe(false);
    const bad2 = clone(sample());
    bad2.profitSharing = { investors: [{ name: "A", capitalPct: 0.7, phase1Pct: 1, phase2Pct: 1 }, { name: "B", capitalPct: 0.5, phase1Pct: 1, phase2Pct: 1 }] };
    expect(InvestmentInputsSchema.safeParse(bad2).success).toBe(false);
    const partial = clone(sample()) as Record<string, unknown>;
    delete (partial.opex as Record<string, unknown>).miscMonthly;
    expect(parseInputs(partial)?.opex.miscMonthly).toEqual([]);
    expect(parseInputs({ foo: 1 })).toBeNull();
    expect(InvestmentInputsSchema.safeParse(blankInputs()).success).toBe(true);
    // khung trống vẫn tính được (không chia cho 0)
    const r = computeInvestment(blankInputs());
    expect(Number.isFinite(r.totalNetProfit)).toBe(true);
  });
});
