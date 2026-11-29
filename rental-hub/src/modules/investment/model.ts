/**
 * MÔ HÌNH ĐẦU TƯ "THUÊ NHÀ → CẢI TẠO → CHO THUÊ LẠI" (master lease) — THUẦN, không CSDL.
 * Dùng được ở server (lưu summary), client (tính lại trực tiếp khi gõ) và test.
 *
 * Quy ước:
 *  - Tiền = VND. Đầu vào là số nguyên; phép tính trung gian theo số thực (giống Excel) và chỉ làm tròn
 *    (Math.round) ở đầu ra (dòng tháng, bảng năm, chỉ số) → tổng theo năm khớp sheet gốc tới từng đồng.
 *  - % lưu dạng số thập phân (0.05 = 5%).
 *  - Tháng 0 = ngày ký HĐ thuê nhà (dòng tiền đầu tư). Tháng 1..N = các tháng của HĐ (N = contractMonths).
 */
import { z } from "zod";

// ============================================================================
// Danh mục cố định
// ============================================================================

export const CAPEX_CATEGORIES = [
  { key: "renovation", label: "Sửa chữa – cải tạo" },
  { key: "furniture", label: "Nội thất" },
  { key: "electrical", label: "Thiết bị điện" },
  { key: "common", label: "Khuôn viên chung" },
  { key: "exterior", label: "Ngoại thất" },
  { key: "marketing", label: "Quảng cáo" },
  { key: "security", label: "An ninh – PCCC" },
  { key: "legal", label: "Pháp lý – thiết kế" },
] as const;
export type CapexKey = (typeof CAPEX_CATEGORIES)[number]["key"];
export const CAPEX_KEYS = CAPEX_CATEGORIES.map((c) => c.key) as [CapexKey, ...CapexKey[]];
export const CAPEX_LABEL: Record<CapexKey, string> = Object.fromEntries(CAPEX_CATEGORIES.map((c) => [c.key, c.label])) as Record<CapexKey, string>;

/** Hạng mục giải ngân thực tế = 8 hạng mục capex + dự phòng + các khoản chi lúc ký HĐ thuê nhà + khác. */
export const EXPENSE_CATEGORIES: Record<string, string> = {
  ...CAPEX_LABEL,
  contingency: "Dự phòng",
  deposit: "Cọc thuê nhà",
  signing: "Chi phí ký HĐ thuê",
  prepaid_rent: "Tiền thuê trả trước",
  other: "Khác",
};

export const SENSITIVITY_OCCUPANCIES = [0.6, 0.7, 0.8, 0.9, 1] as const;
export const SENSITIVITY_PRICE_DELTAS = [-0.2, -0.1, 0, 0.1, 0.2] as const;

// ============================================================================
// Schema đầu vào (zod, có version)
// ============================================================================

const MAX_MONEY = 1_000_000_000_000; // 1.000 tỷ — chặn số gõ nhầm
const money = (label = "Số tiền") =>
  z.number({ error: `${label} phải là số` }).int(`${label} phải là số nguyên (VND)`).min(0, `${label} không được âm`).max(MAX_MONEY, `${label} quá lớn`);
const pct = (min = -1, max = 5) => z.number({ error: "Tỷ lệ phải là số" }).min(min, "Tỷ lệ quá nhỏ").max(max, "Tỷ lệ quá lớn");
const ratio = () => z.number({ error: "Tỷ lệ phải là số" }).min(0, "Tỷ lệ ≥ 0%").max(1, "Tỷ lệ ≤ 100%");
const name = (label = "Tên") => z.string().trim().min(1, `Nhập ${label.toLowerCase()}`).max(120, "Tối đa 120 ký tự");
const optText = (max = 200) => z.string().trim().max(max, `Tối đa ${max} ký tự`).default("");

const NamedAmount = z.object({ name: name("Tên khoản"), amount: money("Số tiền") });
const NamedPct = z.object({ name: name("Tên khoản"), pct: pct(0, 1) });

export const CapexItemSchema = z.object({
  name: name("Tên hạng mục"),
  unit: optText(30),
  qty: z.number({ error: "Số lượng phải là số" }).min(0, "Số lượng ≥ 0").max(1_000_000, "Số lượng quá lớn"),
  unitPrice: money("Đơn giá"),
  note: optText(300),
});

export const CapexCategorySchema = z.object({
  key: z.enum(CAPEX_KEYS),
  items: z.array(CapexItemSchema).max(300).default([]),
  /** Số ước tính nhanh: có giá trị (kể cả 0) thì dùng thay cho tổng chi tiết. */
  quickEstimate: money("Ước tính nhanh").nullable().optional(),
});

export const InvestorShareSchema = z.object({
  name: name("Tên nhà đầu tư"),
  capitalPct: z.number().gt(0, "Tỷ lệ vốn góp > 0%").max(1, "Tỷ lệ vốn góp ≤ 100%"),
  phase1Pct: ratio(),
  phase2Pct: ratio(),
});

export const InvestmentInputsSchema = z
  .object({
    schemaVersion: z.literal(1),
    /** Ngày ký HĐ thuê nhà (tháng 0) — để đối chiếu kế hoạch với thực tế theo tháng lịch. */
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ").nullable().optional(),
    contractMonths: z.number({ error: "Thời hạn HĐ phải là số" }).int("Thời hạn HĐ là số tháng nguyên").min(1, "Thời hạn HĐ ≥ 1 tháng").max(120, "Thời hạn HĐ tối đa 120 tháng"),
    discountRate: pct(0, 1),
    salvageValue: money("Giá trị thu hồi"),
    refundDeposit: z.boolean(),
    lease: z.object({
      monthlyRentYear1: money("Giá thuê năm 1"),
      annualIncrease: pct(0, 1),
      steps: z.array(z.object({ fromYear: z.number().int().min(2, "Từ năm ≥ 2").max(10, "Từ năm ≤ 10"), pct: pct(-0.5, 1) })).max(10).default([]),
      depositAmount: money("Tiền cọc"),
      freeMonths: z.number().int("Số tháng miễn phí là số nguyên").min(0).max(24),
      renovationMonths: z.number().min(0, "Thời gian cải tạo ≥ 0").max(24, "Thời gian cải tạo tối đa 24 tháng"),
      signingCost: money("Chi phí ký HĐ"),
      prepaidMonths: z.number().int("Số tháng trả trước là số nguyên").min(0).max(24),
    }),
    capex: z.object({
      categories: z.array(CapexCategorySchema).max(CAPEX_CATEGORIES.length).default([]),
      contingencyPct: pct(0, 1),
    }),
    revenue: z.object({
      roomTypes: z
        .array(z.object({
          name: name("Tên loại phòng"),
          /** Mã loại phòng (ROOM_TYPES: studio, 1pn...) — để gợi ý giá thị trường. */
          type: z.string().max(30).optional(),
          count: z.number().int("Số phòng là số nguyên").min(0).max(5_000),
          rent: money("Giá phòng"),
          oldRent: money("Giá cũ").nullable().optional(),
        }))
        .min(1, "Cần ít nhất 1 loại phòng")
        .max(30),
      rentIncrease: pct(0, 1),
      occupancyRamp: z.array(ratio()).max(36).default([]),
      stableOccupancy: ratio(),
      otherIncomePerOccupiedRoom: z.array(NamedAmount).max(30).default([]),
      wholeUnitLease: z
        .object({ monthlyRent: money("Tiền thuê mặt bằng"), startMonth: z.number().int().min(1).max(120), annualIncrease: pct(0, 1) })
        .nullable()
        .optional(),
    }),
    opex: z.object({
      fixedMonthly: z.array(NamedAmount).max(30).default([]),
      miscMonthly: z.array(NamedAmount).max(30).default([]),
      perOccupiedRoom: z.array(NamedAmount).max(30).default([]),
      percentOfRevenue: z.array(NamedPct).max(30).default([]),
    }),
    profitSharing: z.object({ investors: z.array(InvestorShareSchema).max(3, "Tối đa 3 nhà đầu tư") }).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    const totalPct = (v.profitSharing?.investors ?? []).reduce((s, i) => s + i.capitalPct, 0);
    if (totalPct > 1 + 1e-9) ctx.addIssue({ code: "custom", path: ["profitSharing", "investors"], message: "Tổng tỷ lệ vốn góp của nhà đầu tư vượt 100%" });
    const pctRev = v.opex.percentOfRevenue.reduce((s, i) => s + i.pct, 0);
    if (pctRev > 1) ctx.addIssue({ code: "custom", path: ["opex", "percentOfRevenue"], message: "Tổng chi phí % doanh thu vượt 100%" });
  });

export type InvestmentInputs = z.infer<typeof InvestmentInputsSchema>;
export type CapexCategoryInput = z.infer<typeof CapexCategorySchema>;
export type CapexItem = z.infer<typeof CapexItemSchema>;

/** Đọc inputs từ jsonb (có thể là bản cũ/thiếu) → inputs hợp lệ hoặc null. */
export function parseInputs(raw: unknown): InvestmentInputs | null {
  const r = InvestmentInputsSchema.safeParse(raw);
  return r.success ? r.data : null;
}

/** Bổ sung đủ 8 hạng mục capex theo đúng thứ tự (giữ dữ liệu đã có). */
export function normalizeCapex(categories: CapexCategoryInput[]): CapexCategoryInput[] {
  return CAPEX_CATEGORIES.map(({ key }) => categories.find((c) => c.key === key) ?? { key, items: [], quickEstimate: null });
}

// ============================================================================
// Kết quả
// ============================================================================

export type MonthRow = {
  month: number; // 0..N
  year: number; // năm HĐ: ceil(m/12), tháng 0 → 0
  operatingRatio: number; // tỷ lệ thời gian hoạt động trong tháng (0..1)
  businessMonth: number; // tháng kinh doanh thứ k (0 = chưa kinh doanh)
  occupancy: number; // tỷ lệ lấp đầy (đã nhân tỷ lệ hoạt động)
  occupiedRooms: number; // số lẻ được
  roomRevenue: number;
  serviceIncome: number; // thu khác theo phòng có khách
  wholeUnitIncome: number; // mặt bằng cho thuê nguyên căn
  otherIncome: number; // serviceIncome + wholeUnitIncome
  revenue: number;
  leaseRent: number; // tiền thuê nhà trả chủ nhà
  fixedCost: number;
  miscCost: number;
  perRoomCost: number;
  percentCost: number;
  opex: number; // fixed + misc + perRoom + %DT
  totalCost: number; // leaseRent + opex
  operatingProfit: number;
  investment: number; // âm = chi đầu tư (tháng 0); dương = thu hồi (hoàn cọc, thanh lý — tháng N)
  netCashFlow: number;
  cumulative: number;
};

export type YearRow = {
  year: number;
  revenue: number;
  leaseRent: number;
  opex: number;
  operatingProfit: number;
  investment: number;
  netCashFlow: number;
  cumulative: number;
};

export type CapitalLine = { key: string; label: string; amount: number; share: number; perRoom: number; fromQuickEstimate?: boolean };

export type SensitivityCell = { occupancy: number; priceDelta: number; monthlyProfit: number; paybackMonths: number | null };

export type InvestorResult = {
  name: string;
  capitalPct: number;
  phase1Pct: number;
  phase2Pct: number;
  capital: number;
  totalReceived: number; // gồm hoàn cọc / thanh lý
  netProfit: number;
  multiple: number | null;
  roiAnnual: number | null;
  irrAnnual: number | null;
  paybackMonth: number | null;
  phase1: { fromMonth: number; toMonth: number; amount: number };
  phase2: { fromMonth: number; toMonth: number; amount: number } | null;
  byYear: number[]; // index 0 = năm 1
  monthly: number[]; // index 0 = tháng 0 (−vốn góp)
};

export type ProfitSharingResult = {
  investors: InvestorResult[];
  operator: { capitalPct: number; capital: number; totalReceived: number; netProfit: number; byYear: number[] };
  /** Phần thu hồi cuối HĐ (cọc + thanh lý) chia theo % vốn góp. */
  endRecovery: number;
};

export type InvestmentResult = {
  months: MonthRow[];
  years: YearRow[];
  totalRooms: number;
  capex: { categories: { key: CapexKey; label: string; amount: number; detailTotal: number; fromQuickEstimate: boolean }[]; subtotal: number; contingency: number; total: number };
  /** Vốn đầu tư ban đầu (tháng 0) = capex + dự phòng + cọc + chi phí ký + tiền thuê trả trước. */
  initialInvestment: number;
  capitalStructure: CapitalLine[];
  /** Tổng vốn cần chuẩn bị = −min(lũy kế tháng 0..N) (vốn ban đầu + bù lỗ giai đoạn đầu). */
  totalCapitalNeeded: number;
  paybackMonth: number | null;
  stableMonthlyProfitYear1: number;
  stableMonth: number | null; // tháng dùng cho chỉ số trên (null = tính theo trạng thái ổn định giả định)
  totalNetProfit: number;
  roiAnnual: number | null;
  irrAnnual: number | null;
  irrMonthly: number | null;
  npv: number;
  breakEvenOccupancy: number | null;
  sensitivity: { occupancies: number[]; priceDeltas: number[]; base: number; cells: SensitivityCell[][] };
  profitSharing: ProfitSharingResult | null;
  /** Tỷ lệ tiền thuê nhà / doanh thu ở tháng ổn định năm 1 (phục vụ kết luận) */
  rentToRevenueYear1: number | null;
};

// ============================================================================
// Hàm tài chính
// ============================================================================

const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** NPV của chuỗi dòng tiền (phần tử 0 không chiết khấu). */
export function npvOf(rate: number, flows: readonly number[]): number {
  let s = 0;
  for (let t = 0; t < flows.length; t++) s += flows[t] / Math.pow(1 + rate, t);
  return s;
}

/**
 * IRR theo kỳ (tháng) — Newton-Raphson, không hội tụ thì chia đôi (bisection) trên các khoảng đổi dấu.
 * Trả null nếu dòng tiền không đổi dấu hoặc không tìm được nghiệm.
 */
export function irr(flows: readonly number[], guess = 0.01): number | null {
  if (!flows.some((f) => f > 0) || !flows.some((f) => f < 0)) return null;
  const scale = Math.max(1, sum(flows.map(Math.abs)));
  const tol = scale * 1e-10;
  // 1) Newton
  let r = guess;
  for (let i = 0; i < 100; i++) {
    let f = 0;
    let df = 0;
    for (let t = 0; t < flows.length; t++) {
      const d = Math.pow(1 + r, t);
      f += flows[t] / d;
      df -= (t * flows[t]) / (d * (1 + r));
    }
    if (!Number.isFinite(f) || !Number.isFinite(df) || df === 0) break;
    const next = r - f / df;
    if (!Number.isFinite(next) || next <= -0.9999) break;
    if (Math.abs(next - r) < 1e-13) {
      r = next;
      break;
    }
    r = next;
  }
  if (r > -0.9999 && Number.isFinite(r) && Math.abs(npvOf(r, flows)) <= scale * 1e-7) return r;
  // 2) Bisection dự phòng
  const grid = [-0.99, -0.9, -0.5, -0.2, -0.1, -0.05, -0.01, 0, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 50];
  for (let g = 0; g + 1 < grid.length; g++) {
    let lo = grid[g];
    let hi = grid[g + 1];
    let flo = npvOf(lo, flows);
    const fhi = npvOf(hi, flows);
    if (!Number.isFinite(flo) || !Number.isFinite(fhi) || Math.sign(flo) === Math.sign(fhi)) continue;
    for (let i = 0; i < 300; i++) {
      const mid = (lo + hi) / 2;
      const fm = npvOf(mid, flows);
      if (Math.abs(fm) <= tol || hi - lo < 1e-15) return mid;
      if (Math.sign(fm) === Math.sign(flo)) {
        lo = mid;
        flo = fm;
      } else hi = mid;
    }
    return (lo + hi) / 2;
  }
  return null;
}

/**
 * Lãi suất chiết khấu tháng từ lãi suất năm.
 * Đã thử 2 cách với số mẫu của Co-Founder: r/12 → NPV 4.088.286.672 (lệch); (1+r)^(1/12)−1 → 4.192.900.401 (KHỚP 4.192.900.402).
 * → Dùng lãi suất tháng TƯƠNG ĐƯƠNG (1+r)^(1/12)−1.
 */
export const monthlyDiscountRate = (annual: number) => Math.pow(1 + annual, 1 / 12) - 1;

// ============================================================================
// Các thành phần của mô hình
// ============================================================================

/** Giá thuê nhà / tháng của năm HĐ thứ y (y ≥ 1). Tăng đều; hoặc theo lộ trình steps (cộng dồn) khi annualIncrease = 0. */
export function leaseRentForYear(lease: InvestmentInputs["lease"], year: number): number {
  const y = Math.max(1, year);
  if (lease.annualIncrease !== 0) return lease.monthlyRentYear1 * Math.pow(1 + lease.annualIncrease, y - 1);
  let rent = lease.monthlyRentYear1;
  const steps = [...lease.steps].sort((a, b) => a.fromYear - b.fromYear);
  for (const s of steps) if (s.fromYear <= y) rent *= 1 + s.pct;
  return rent;
}

/** Tiền thuê nhà phải trả trong tháng m (0 nếu miễn phí hoặc đã trả trước ở tháng 0). */
export function leaseRentForMonth(lease: InvestmentInputs["lease"], m: number): number {
  if (m <= 0) return 0;
  if (m <= lease.freeMonths) return 0;
  if (m <= lease.freeMonths + lease.prepaidMonths) return 0;
  return leaseRentForYear(lease, Math.ceil(m / 12));
}

export function capexCategoryAmount(c: CapexCategoryInput): { amount: number; detailTotal: number; fromQuickEstimate: boolean } {
  const detailTotal = sum(c.items.map((it) => Math.round(it.qty * it.unitPrice)));
  const quick = c.quickEstimate;
  if (quick !== null && quick !== undefined) return { amount: quick, detailTotal, fromQuickEstimate: true };
  return { amount: detailTotal, detailTotal, fromQuickEstimate: false };
}

export function computeCapex(capex: InvestmentInputs["capex"]) {
  const categories = normalizeCapex(capex.categories).map((c) => ({ key: c.key, label: CAPEX_LABEL[c.key], ...capexCategoryAmount(c) }));
  const subtotal = sum(categories.map((c) => c.amount));
  // Dự phòng làm tròn XUỐNG tới đồng (tiền nguyên VND) — khớp sheet mẫu: 948.959.990 × 5% → 47.447.999 → 996.407.989
  const contingency = Math.floor(subtotal * capex.contingencyPct);
  return { categories, subtotal, contingency, total: subtotal + contingency };
}

export const totalRoomsOf = (inputs: InvestmentInputs) => sum(inputs.revenue.roomTypes.map((r) => r.count));
const roomRentBase = (inputs: InvestmentInputs) => sum(inputs.revenue.roomTypes.map((r) => r.count * r.rent));

function wholeUnitIncomeForMonth(inputs: InvestmentInputs, m: number): number {
  const w = inputs.revenue.wholeUnitLease;
  if (!w || w.monthlyRent <= 0 || m < Math.max(1, w.startMonth)) return 0;
  return w.monthlyRent * Math.pow(1 + w.annualIncrease, Math.ceil(m / 12) - 1);
}

/** Lấp đầy kế hoạch của tháng kinh doanh thứ k (chưa nhân tỷ lệ hoạt động). */
export function plannedOccupancy(inputs: InvestmentInputs, k: number): number {
  if (k <= 0) return 0;
  const ramp = inputs.revenue.occupancyRamp;
  return k <= ramp.length ? ramp[k - 1] : inputs.revenue.stableOccupancy;
}

type MonthCalc = Omit<MonthRow, "investment" | "netCashFlow" | "cumulative">;

/** Tính doanh thu/chi phí của 1 tháng (không gồm dòng đầu tư). Có thể ép lấp đầy & hệ số giá để phân tích độ nhạy. */
function calcMonth(inputs: InvestmentInputs, m: number, override?: { occupancy: number; priceFactor: number; businessMonth: number }): MonthCalc {
  const { revenue: rev, opex, lease } = inputs;
  const totalRooms = totalRoomsOf(inputs);
  const renov = lease.renovationMonths;
  const operatingRatio = override ? 1 : m <= 0 ? 0 : clamp(m - renov, 0, 1);
  const k = override ? override.businessMonth : m - Math.floor(renov);
  const businessMonth = operatingRatio > 0 && k > 0 ? k : 0;
  const occupancy = override ? override.occupancy : businessMonth > 0 ? plannedOccupancy(inputs, businessMonth) * operatingRatio : 0;
  const occupiedRooms = totalRooms * occupancy;
  const priceFactor = (override?.priceFactor ?? 1) * (businessMonth > 0 ? Math.pow(1 + rev.rentIncrease, Math.floor((businessMonth - 1) / 12)) : 1);
  const roomRevenue = businessMonth > 0 ? roomRentBase(inputs) * priceFactor * occupancy : 0;
  const serviceIncome = occupiedRooms * sum(rev.otherIncomePerOccupiedRoom.map((x) => x.amount));
  const wholeUnitIncome = wholeUnitIncomeForMonth(inputs, m);
  const otherIncome = serviceIncome + wholeUnitIncome;
  const revenue = roomRevenue + otherIncome;
  const leaseRent = override ? leaseRentForYear(lease, Math.ceil(m / 12)) : leaseRentForMonth(lease, m);
  const isMonth = m >= 1;
  const fixedCost = isMonth ? sum(opex.fixedMonthly.map((x) => x.amount)) : 0;
  const miscCost = isMonth ? sum(opex.miscMonthly.map((x) => x.amount)) : 0;
  const perRoomCost = occupiedRooms * sum(opex.perOccupiedRoom.map((x) => x.amount));
  const percentCost = revenue * sum(opex.percentOfRevenue.map((x) => x.pct));
  const opexTotal = fixedCost + miscCost + perRoomCost + percentCost;
  const totalCost = leaseRent + opexTotal;
  return {
    month: m, year: m <= 0 ? 0 : Math.ceil(m / 12), operatingRatio, businessMonth, occupancy, occupiedRooms,
    roomRevenue, serviceIncome, wholeUnitIncome, otherIncome, revenue, leaseRent,
    fixedCost, miscCost, perRoomCost, percentCost, opex: opexTotal, totalCost, operatingProfit: revenue - totalCost,
  };
}

/**
 * Lợi nhuận 1 tháng ở trạng thái ổn định NĂM 1: giá phòng năm 1 × (1+priceDelta), lấp đầy cho trước, tiền thuê nhà năm 1,
 * mặt bằng (nếu bắt đầu trong năm 1). Dùng cho độ nhạy & lấp đầy hòa vốn.
 */
export function steadyMonthProfitYear1(inputs: InvestmentInputs, occupancy: number, priceDelta = 0): number {
  const m = 12; // tháng đại diện năm 1: giá thuê nhà năm 1, mặt bằng đã bắt đầu nếu startMonth ≤ 12
  return calcMonth(inputs, m, { occupancy, priceFactor: 1 + priceDelta, businessMonth: 1 }).operatingProfit;
}

// ============================================================================
// Mô hình chính
// ============================================================================

export function computeInvestment(inputs: InvestmentInputs): InvestmentResult {
  const N = inputs.contractMonths;
  const { lease } = inputs;
  const totalRooms = totalRoomsOf(inputs);
  const capex = computeCapex(inputs.capex);
  const prepaidRent = lease.prepaidMonths * leaseRentForYear(lease, 1);
  const initialInvestment = capex.total + lease.depositAmount + lease.signingCost + prepaidRent;
  const endRecovery = (inputs.refundDeposit ? lease.depositAmount : 0) + inputs.salvageValue;

  // --- Dòng tiền theo tháng (số thực, chưa làm tròn) ---
  const raw: MonthRow[] = [];
  let cumulative = 0;
  for (let m = 0; m <= N; m++) {
    const c = calcMonth(inputs, m);
    let investment = 0;
    if (m === 0) investment -= initialInvestment;
    if (m === N) investment += endRecovery;
    const netCashFlow = c.operatingProfit + investment;
    cumulative += netCashFlow;
    raw.push({ ...c, investment, netCashFlow, cumulative });
  }
  const flows = raw.map((r) => r.netCashFlow);

  // --- Chỉ số ---
  const minCum = Math.min(...raw.map((r) => r.cumulative));
  const totalCapitalNeeded = Math.max(0, -minCum);
  const paybackRow = raw.find((r) => r.month >= 1 && r.cumulative >= 0);
  const paybackMonth = paybackRow ? paybackRow.month : null;
  const totalNetProfit = raw[N].cumulative;
  const roiAnnual = totalCapitalNeeded > 0 ? totalNetProfit / totalCapitalNeeded / (N / 12) : null;
  const irrMonthly = irr(flows);
  const irrAnnual = irrMonthly === null ? null : Math.pow(1 + irrMonthly, 12) - 1;
  const npv = npvOf(monthlyDiscountRate(inputs.discountRate), flows);

  // Lợi nhuận tháng ổn định năm 1: tháng đầu tiên trong năm 1 đã hoạt động trọn tháng, đạt lấp đầy ổn định
  // và phải trả tiền thuê nhà (không rơi vào tháng miễn phí / trả trước). Không có → trạng thái ổn định giả định.
  const stable = inputs.revenue.stableOccupancy;
  const stableRow = raw.find(
    (r) => r.month >= 1 && r.month <= Math.min(12, N) && r.operatingRatio >= 1 && r.businessMonth > 0 &&
      r.occupancy >= stable - 1e-9 && r.month > lease.freeMonths + lease.prepaidMonths,
  );
  const stableMonthlyProfitYear1 = stableRow ? stableRow.operatingProfit : steadyMonthProfitYear1(inputs, stable, 0);

  // Lấp đầy hòa vốn: lợi nhuận ổn định năm 1 tuyến tính theo lấp đầy → giải a·o + b = 0
  const b = steadyMonthProfitYear1(inputs, 0, 0);
  const a = steadyMonthProfitYear1(inputs, 1, 0) - b;
  const breakEvenOccupancy = a > 0 ? Math.max(0, -b / a) : b >= 0 ? 0 : null;

  // --- Bảng theo năm ---
  const yearsCount = Math.ceil(N / 12);
  const years: YearRow[] = [];
  for (let y = 1; y <= yearsCount; y++) {
    const rows = raw.filter((r) => (y === 1 ? r.month <= 12 : r.year === y));
    const opRows = rows.filter((r) => r.month >= 1);
    years.push({
      year: y,
      revenue: Math.round(sum(opRows.map((r) => r.revenue))),
      leaseRent: Math.round(sum(opRows.map((r) => r.leaseRent))),
      opex: Math.round(sum(opRows.map((r) => r.opex))),
      operatingProfit: Math.round(sum(opRows.map((r) => r.operatingProfit))),
      investment: Math.round(sum(rows.map((r) => r.investment))),
      netCashFlow: Math.round(sum(rows.map((r) => r.netCashFlow))),
      cumulative: Math.round(rows[rows.length - 1].cumulative),
    });
  }

  // --- Độ nhạy: số tháng hoàn vốn nhanh = vốn ban đầu ÷ LN tháng ổn định năm 1 ---
  const cells: SensitivityCell[][] = SENSITIVITY_OCCUPANCIES.map((occ) =>
    SENSITIVITY_PRICE_DELTAS.map((pd) => {
      const p = steadyMonthProfitYear1(inputs, occ, pd);
      return { occupancy: occ, priceDelta: pd, monthlyProfit: Math.round(p), paybackMonths: p > 0 ? initialInvestment / p : null };
    }),
  );

  // --- Cơ cấu vốn ---
  const structure: Omit<CapitalLine, "share" | "perRoom">[] = [
    ...capex.categories.map((c) => ({ key: c.key, label: c.label, amount: c.amount, fromQuickEstimate: c.fromQuickEstimate })),
    { key: "contingency", label: `Dự phòng (${fmtPct(inputs.capex.contingencyPct)})`, amount: capex.contingency },
    { key: "deposit", label: "Cọc thuê nhà", amount: lease.depositAmount },
    { key: "signing", label: "Chi phí ký HĐ thuê", amount: lease.signingCost },
    { key: "prepaid_rent", label: `Tiền thuê trả trước (${lease.prepaidMonths} tháng)`, amount: prepaidRent },
  ];
  const capitalStructure: CapitalLine[] = structure.map((l) => ({
    ...l,
    amount: Math.round(l.amount),
    share: initialInvestment > 0 ? l.amount / initialInvestment : 0,
    perRoom: totalRooms > 0 ? Math.round(l.amount / totalRooms) : 0,
  }));

  const steady = calcMonth(inputs, 12, { occupancy: stable, priceFactor: 1, businessMonth: 1 });

  const profitSharing = computeProfitSharing(inputs, raw, totalCapitalNeeded, endRecovery);

  const R = Math.round;
  return {
    months: raw.map((r) => ({
      ...r,
      roomRevenue: R(r.roomRevenue), serviceIncome: R(r.serviceIncome), wholeUnitIncome: R(r.wholeUnitIncome), otherIncome: R(r.otherIncome),
      revenue: R(r.revenue), leaseRent: R(r.leaseRent), fixedCost: R(r.fixedCost), miscCost: R(r.miscCost), perRoomCost: R(r.perRoomCost),
      percentCost: R(r.percentCost), opex: R(r.opex), totalCost: R(r.totalCost), operatingProfit: R(r.operatingProfit),
      investment: R(r.investment), netCashFlow: R(r.netCashFlow), cumulative: R(r.cumulative),
    })),
    years,
    totalRooms,
    capex: {
      categories: capex.categories.map((c) => ({ ...c, amount: R(c.amount) })),
      subtotal: R(capex.subtotal), contingency: R(capex.contingency), total: R(capex.total),
    },
    initialInvestment: R(initialInvestment),
    capitalStructure,
    totalCapitalNeeded: R(totalCapitalNeeded),
    paybackMonth,
    stableMonthlyProfitYear1: R(stableMonthlyProfitYear1),
    stableMonth: stableRow?.month ?? null,
    totalNetProfit: R(totalNetProfit),
    roiAnnual,
    irrAnnual,
    irrMonthly,
    npv: R(npv),
    breakEvenOccupancy,
    sensitivity: { occupancies: [...SENSITIVITY_OCCUPANCIES], priceDeltas: [...SENSITIVITY_PRICE_DELTAS], base: R(initialInvestment), cells },
    profitSharing,
    rentToRevenueYear1: steady.revenue > 0 ? steady.leaseRent / steady.revenue : null,
  };
}

/**
 * CHIA LỢI NHUẬN NHÀ ĐẦU TƯ.
 *  - Vốn góp NĐT i = capitalPct_i × tổng vốn cần chuẩn bị (giải ngân ở tháng 0).
 *  - Mỗi tháng có lợi nhuận hoạt động > 0: NĐT i nhận LN × capitalPct_i × (phase1Pct tới HẾT tháng mà lũy kế
 *    NĐT nhận ≥ vốn góp; từ tháng sau dùng phase2Pct). Nhà vận hành nhận phần còn lại.
 *  - Tháng lỗ không chia (đã được bù bằng phần "bù lỗ" trong tổng vốn cần chuẩn bị).
 *  - Hoàn cọc + giá trị thu hồi cuối HĐ chia theo % vốn góp (phần còn lại cho nhà vận hành).
 */
function computeProfitSharing(inputs: InvestmentInputs, raw: MonthRow[], totalCapital: number, endRecovery: number): ProfitSharingResult | null {
  const list = inputs.profitSharing?.investors ?? [];
  if (list.length === 0) return null;
  const N = inputs.contractMonths;
  const yearsCount = Math.ceil(N / 12);
  const totalPct = sum(list.map((i) => i.capitalPct));
  const operatorPct = Math.max(0, 1 - totalPct);
  const operatorByYear = new Array<number>(yearsCount).fill(0);

  const states = list.map((inv) => ({
    inv,
    capital: inv.capitalPct * totalCapital,
    received: 0,
    paybackMonth: null as number | null,
    monthly: [-(inv.capitalPct * totalCapital)] as number[],
    phase1: 0,
    phase2: 0,
  }));

  for (let m = 1; m <= N; m++) {
    const profit = raw[m].operatingProfit;
    const y = Math.ceil(m / 12) - 1;
    let distributed = 0;
    for (const s of states) {
      let x = 0;
      if (profit > 0) {
        const inPhase2 = s.paybackMonth !== null;
        x = profit * s.inv.capitalPct * (inPhase2 ? s.inv.phase2Pct : s.inv.phase1Pct);
        if (inPhase2) s.phase2 += x;
        else s.phase1 += x;
        s.received += x;
        if (!inPhase2 && s.received >= s.capital - 1e-6) s.paybackMonth = m; // đủ vốn ở tháng này → GĐ2 từ tháng sau
      }
      distributed += x;
      s.monthly.push(x);
    }
    if (profit > 0) operatorByYear[y] += profit - distributed;
  }
  // Thu hồi cuối HĐ
  for (const s of states) {
    const share = endRecovery * s.inv.capitalPct;
    s.monthly[N] += share;
    s.received += share;
    if (s.paybackMonth !== null && s.paybackMonth < N) s.phase2 += share;
    else s.phase1 += share;
    if (s.paybackMonth === null && s.received >= s.capital - 1e-6 && s.capital > 0) s.paybackMonth = N;
  }
  operatorByYear[yearsCount - 1] += endRecovery * operatorPct;

  const R = Math.round;
  const investors: InvestorResult[] = states.map((s) => {
    const byYear = new Array<number>(yearsCount).fill(0);
    for (let m = 1; m <= N; m++) byYear[Math.ceil(m / 12) - 1] += s.monthly[m];
    const r = irr(s.monthly);
    const pb = s.paybackMonth;
    const phase1End = pb !== null && pb < N ? pb : N;
    return {
      name: s.inv.name,
      capitalPct: s.inv.capitalPct,
      phase1Pct: s.inv.phase1Pct,
      phase2Pct: s.inv.phase2Pct,
      capital: R(s.capital),
      totalReceived: R(s.received),
      netProfit: R(s.received - s.capital),
      multiple: s.capital > 0 ? s.received / s.capital : null,
      roiAnnual: s.capital > 0 ? (s.received - s.capital) / s.capital / (N / 12) : null,
      irrAnnual: r === null ? null : Math.pow(1 + r, 12) - 1,
      paybackMonth: pb,
      phase1: { fromMonth: 1, toMonth: phase1End, amount: R(s.phase1) },
      phase2: pb !== null && pb < N ? { fromMonth: pb + 1, toMonth: N, amount: R(s.phase2) } : null,
      byYear: byYear.map(R),
      monthly: s.monthly.map(R),
    };
  });
  const operatorCapital = operatorPct * totalCapital;
  const operatorReceived = sum(operatorByYear);
  return {
    investors,
    operator: {
      capitalPct: operatorPct,
      capital: R(operatorCapital),
      totalReceived: R(operatorReceived),
      netProfit: R(operatorReceived - operatorCapital),
      byYear: operatorByYear.map(R),
    },
    endRecovery: R(endRecovery),
  };
}

// ============================================================================
// Tóm tắt (lưu vào investment_projects.summary để hiện danh sách nhanh)
// ============================================================================

export type InvestmentSummary = {
  schemaVersion: 1;
  computedAt: string;
  totalRooms: number;
  contractMonths: number;
  capexTotal: number;
  initialInvestment: number;
  totalCapitalNeeded: number;
  paybackMonth: number | null;
  stableMonthlyProfitYear1: number;
  totalNetProfit: number;
  roiAnnual: number | null;
  irrAnnual: number | null;
  npv: number;
  breakEvenOccupancy: number | null;
};

export function summarize(r: InvestmentResult, inputs: InvestmentInputs, now = new Date()): InvestmentSummary {
  return {
    schemaVersion: 1,
    computedAt: now.toISOString(),
    totalRooms: r.totalRooms,
    contractMonths: inputs.contractMonths,
    capexTotal: r.capex.total,
    initialInvestment: r.initialInvestment,
    totalCapitalNeeded: r.totalCapitalNeeded,
    paybackMonth: r.paybackMonth,
    stableMonthlyProfitYear1: r.stableMonthlyProfitYear1,
    totalNetProfit: r.totalNetProfit,
    roiAnnual: r.roiAnnual,
    irrAnnual: r.irrAnnual,
    npv: r.npv,
    breakEvenOccupancy: r.breakEvenOccupancy,
  };
}

/** Đọc summary jsonb (có thể null / bản cũ). */
export function readSummary(raw: unknown): Partial<InvestmentSummary> | null {
  if (!raw || typeof raw !== "object") return null;
  return raw as Partial<InvestmentSummary>;
}

/** 0.0634 → "6,3%" */
export function fmtPct(x: number | null | undefined, digits = 1): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  return `${(x * 100).toFixed(digits).replace(".", ",")}%`;
}

// ============================================================================
// Mẫu
// ============================================================================

/** Bộ thông số MẪU lấy từ file Excel thật của Co-Founder (nhà 6 tầng, 51 phòng). Dùng cho test chuẩn & nút "Tạo từ mẫu". */
export function sampleMasterLeaseInputs(): InvestmentInputs {
  const quick: Record<CapexKey, number> = {
    renovation: 79_500_000, furniture: 533_459_990, electrical: 215_000_000, common: 10_000_000,
    exterior: 55_000_000, marketing: 3_000_000, security: 53_000_000, legal: 0,
  };
  return {
    schemaVersion: 1,
    startDate: null,
    contractMonths: 72,
    discountRate: 0.12,
    salvageValue: 0,
    refundDeposit: true,
    lease: {
      monthlyRentYear1: 160_000_000,
      annualIncrease: 0,
      steps: [{ fromYear: 3, pct: 0.063 }],
      depositAmount: 400_000_000,
      freeMonths: 1,
      renovationMonths: 0.5,
      signingCost: 70_000_000,
      prepaidMonths: 1,
    },
    capex: {
      categories: CAPEX_CATEGORIES.map(({ key }) => ({ key, items: [], quickEstimate: quick[key] })),
      contingencyPct: 0.05,
    },
    revenue: {
      roomTypes: [
        { name: "Studio có cửa sổ", type: "studio", count: 34, rent: 4_600_000, oldRent: 3_200_000 },
        { name: "Studio không cửa sổ", type: "studio", count: 17, rent: 4_200_000, oldRent: 3_000_000 },
      ],
      rentIncrease: 0.05,
      occupancyRamp: [0.65, 0.65, 0.95],
      stableOccupancy: 0.95,
      otherIncomePerOccupiedRoom: [
        { name: "Điện", amount: 500_000 },
        { name: "Nước", amount: 50_000 },
        { name: "Dịch vụ", amount: 150_000 },
        { name: "Xe", amount: 100_000 },
        { name: "Máy giặt", amount: 50_000 },
      ],
      wholeUnitLease: { monthlyRent: 35_000_000, startMonth: 1, annualIncrease: 0 },
    },
    opex: {
      fixedMonthly: [
        { name: "Lương quản lý", amount: 3_000_000 },
        { name: "Internet", amount: 360_000 },
        { name: "Rác", amount: 2_500_000 },
        { name: "Điện nước khu vực chung", amount: 0 },
        { name: "Bảo trì", amount: 0 },
      ],
      miscMonthly: [
        { name: "Giao tế", amount: 1_000_000 },
        { name: "Linh tinh", amount: 300_000 },
      ],
      perOccupiedRoom: [
        { name: "Điện trả EVN", amount: 400_000 },
        { name: "Nước", amount: 0 },
      ],
      percentOfRevenue: [
        { name: "Sửa chữa", pct: 0.02 },
        { name: "Hoa hồng / marketing", pct: 0.04 },
        { name: "Thuế", pct: 0 },
      ],
    },
    profitSharing: { investors: [{ name: "Nhà đầu tư 1", capitalPct: 1, phase1Pct: 0.8, phase2Pct: 0.5 }] },
  };
}

/** Bộ thông số trống (khung) cho dự án mới. */
export function blankInputs(): InvestmentInputs {
  return {
    schemaVersion: 1,
    startDate: null,
    contractMonths: 60,
    discountRate: 0.12,
    salvageValue: 0,
    refundDeposit: true,
    lease: { monthlyRentYear1: 0, annualIncrease: 0, steps: [], depositAmount: 0, freeMonths: 0, renovationMonths: 1, signingCost: 0, prepaidMonths: 0 },
    capex: { categories: CAPEX_CATEGORIES.map(({ key }) => ({ key, items: [], quickEstimate: null })), contingencyPct: 0.05 },
    revenue: {
      roomTypes: [{ name: "Studio", type: "studio", count: 10, rent: 0, oldRent: null }],
      rentIncrease: 0.05,
      occupancyRamp: [0.5, 0.7, 0.9],
      stableOccupancy: 0.9,
      otherIncomePerOccupiedRoom: [
        { name: "Điện", amount: 0 }, { name: "Nước", amount: 0 }, { name: "Dịch vụ", amount: 0 }, { name: "Xe", amount: 0 }, { name: "Máy giặt", amount: 0 },
      ],
      wholeUnitLease: null,
    },
    opex: {
      fixedMonthly: [
        { name: "Lương quản lý", amount: 0 }, { name: "Internet", amount: 0 }, { name: "Rác", amount: 0 },
        { name: "Điện nước khu vực chung", amount: 0 }, { name: "Bảo trì", amount: 0 },
      ],
      miscMonthly: [{ name: "Giao tế", amount: 0 }, { name: "Linh tinh", amount: 0 }],
      perOccupiedRoom: [{ name: "Điện trả EVN", amount: 0 }, { name: "Nước", amount: 0 }],
      percentOfRevenue: [{ name: "Sửa chữa", pct: 0.02 }, { name: "Hoa hồng / marketing", pct: 0.04 }, { name: "Thuế", pct: 0 }],
    },
    profitSharing: null,
  };
}
