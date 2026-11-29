/**
 * MODULE KHÁCH HÀNG & HỢP ĐỒNG — logic thuần (không phụ thuộc server/CSDL).
 * Dùng được ở server, client component và test.
 */
import { diffDays } from "@/core/format";

/* ============================== Che dữ liệu nhạy cảm ============================== */

export const MASK = "•••";

/** Giữ `head` ký tự đầu + `tail` ký tự cuối, giữa thay bằng •••. Chuỗi ngắn thì che nhiều hơn (luôn che ≥ 1/2). */
function maskMiddle(value: string, head: number, tail: number): string {
  const s = value.trim();
  if (!s) return s;
  if (s.length < head + tail + 2) {
    const keep = Math.floor(s.length / 4);
    return `${s.slice(0, keep)}${MASK}${keep > 0 ? s.slice(-keep) : ""}`;
  }
  return `${s.slice(0, head)}${MASK}${s.slice(-tail)}`;
}

/** "0900123456" → "0900•••456" */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return phone ?? null;
  return maskMiddle(phone.replace(/[\s.-]/g, ""), 4, 3);
}

/** CCCD/hộ chiếu: "079212345678" → "079•••678" */
export function maskId(id: string | null | undefined): string | null {
  if (!id) return id ?? null;
  return maskMiddle(id.replace(/[\s.-]/g, ""), 3, 3);
}

/** Địa chỉ thường trú: chỉ giữ phần tỉnh/thành cuối. "Xã Tân Phú, Đồng Nai" → "•••, Đồng Nai" */
export function maskAddress(address: string | null | undefined): string | null {
  if (!address) return address ?? null;
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? `${MASK}, ${parts[parts.length - 1]}` : MASK;
}

/** Che các dãy số giống SĐT nằm trong văn bản tự do (vd liên hệ khẩn cấp "Mẹ: 0900 123 456"). */
export function maskPhonesInText(text: string | null | undefined): string | null {
  if (!text) return text ?? null;
  return text.replace(/\+?\d[\d .-]{5,}\d/g, (m) => {
    const digits = m.replace(/\D/g, "");
    return digits.length >= 7 ? (maskPhone(digits) ?? m) : m;
  });
}

/* ============================== Chuẩn hóa dữ liệu nhập ============================== */

/** "+84 900.123.456" → "0900123456". Không phải số → chuỗi rỗng. */
export function normalizePhone(input: string | null | undefined): string {
  if (!input) return "";
  let d = input.replace(/[^\d+]/g, "");
  if (d.startsWith("+84")) d = "0" + d.slice(3);
  else if (d.startsWith("84") && d.length === 11) d = "0" + d.slice(2);
  return d.replace(/\D/g, "");
}

export function isValidPhone(p: string): boolean {
  return /^\d{8,12}$/.test(p);
}

/** CCCD / hộ chiếu: bỏ khoảng trắng, dấu chấm, gạch; viết hoa. */
export function normalizeIdNumber(input: string | null | undefined): string {
  if (!input) return "";
  return input.replace(/[\s.-]/g, "").toUpperCase();
}

export function isValidIdNumber(s: string): boolean {
  return /^[A-Z0-9]{6,20}$/.test(s);
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID_RE.test(s);

export function isValidISODate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/* ============================== Tìm kiếm tiếng Việt không dấu ============================== */

const VI_GROUPS: [string, string][] = [
  ["a", "àáạảãâầấậẩẫăằắặẳẵÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴ"],
  ["e", "èéẹẻẽêềếệểễÈÉẸẺẼÊỀẾỆỂỄ"],
  ["i", "ìíịỉĩÌÍỊỈĨ"],
  ["o", "òóọỏõôồốộổỗơờớợởỡÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠ"],
  ["u", "ùúụủũưừứựửữÙÚỤỦŨƯỪỨỰỬỮ"],
  ["y", "ỳýỵỷỹỲÝỴỶỸ"],
  ["d", "đĐ"],
];
/** Dùng với SQL: translate(lower(col), VI_FOLD_FROM, VI_FOLD_TO) */
export const VI_FOLD_FROM = VI_GROUPS.map(([, chars]) => chars).join("");
export const VI_FOLD_TO = VI_GROUPS.map(([base, chars]) => base.repeat([...chars].length)).join("");
const FOLD_MAP = new Map<string, string>();
for (const [base, chars] of VI_GROUPS) for (const ch of chars) FOLD_MAP.set(ch, base);

/** "Nguyễn Đức Ánh" → "nguyen duc anh" (khớp với translate() phía SQL). */
export function foldVi(s: string): string {
  return [...s.normalize("NFC")].map((ch) => FOLD_MAP.get(ch) ?? ch).join("").toLowerCase().trim();
}

/** Escape ký tự đặc biệt của LIKE. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/* ============================== Mã hợp đồng ============================== */

/** HĐ-{mã tòa}-{mã phòng}-{yyMMdd} (theo ngày bắt đầu). */
export function contractCodeBase(buildingCode: string, roomCode: string, startDate: string): string {
  const yymmdd = startDate.replace(/-/g, "").slice(2, 8);
  return `HĐ-${buildingCode}-${roomCode}-${yymmdd}`;
}

/** Mã chưa bị dùng: base, base-2, base-3... */
export function nextContractCode(base: string, existing: Iterable<string>): string {
  const used = new Set(existing);
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) {
    const code = `${base}-${i}`;
    if (!used.has(code)) return code;
  }
}

/* ============================== Thời hạn hợp đồng ============================== */

/** Số tháng tròn giữa 2 ngày ISO (b ≥ a). */
export function monthsBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  let m = (by - ay) * 12 + (bm - am);
  if (bd < ad) m -= 1;
  return Math.max(0, m);
}

/** Số ngày còn lại tới ngày hết hạn (âm = quá hạn). null nếu HĐ không có ngày kết thúc. */
export function daysLeft(endDate: string | null | undefined, today: string): number | null {
  if (!endDate) return null;
  return diffDays(today, endDate);
}

export function daysLeftLabel(days: number | null): string {
  if (days === null) return "Không thời hạn";
  if (days > 0) return `Còn ${days} ngày`;
  if (days === 0) return "Hết hạn hôm nay";
  return `Quá hạn ${-days} ngày`;
}

export function daysLeftTone(days: number | null): "gray" | "green" | "amber" | "orange" | "red" {
  if (days === null) return "gray";
  if (days < 0) return "red";
  if (days <= 30) return "orange";
  if (days <= 60) return "amber";
  return "green";
}

/** Trạng thái phòng khi lập HĐ: bắt đầu sau hôm nay → giữ chỗ (đã cọc), ngược lại → đang ở. */
export function roomStatusForNewContract(startDate: string, today: string): "reserved" | "occupied" {
  return startDate > today ? "reserved" : "occupied";
}

/* ============================== Dịch vụ theo hợp đồng ============================== */

export type ServiceKindLike = "metered" | "per_person" | "per_room" | "per_unit";

/** Số lượng áp dụng: theo người = số người ở; theo số lượng = số nhập (≥1); còn lại = 1. */
export function serviceQuantity(kind: ServiceKindLike, occupants: number, inputQty?: number | null): number {
  if (kind === "per_person") return Math.max(1, Math.round(occupants));
  if (kind === "per_unit") return Math.max(1, Math.round(inputQty ?? 1));
  return 1;
}

/** Giá hiệu lực: giá riêng của HĐ (nếu có) hoặc giá tòa. */
export function effectiveUnitPrice(override: number | null | undefined, buildingPrice: number): number {
  return override === null || override === undefined ? buildingPrice : override;
}

/** Tiền dự kiến/tháng của 1 dịch vụ (metered phụ thuộc chỉ số → null). */
export function estimateServiceAmount(kind: ServiceKindLike, quantity: number, unitPrice: number): number | null {
  if (kind === "metered") return null;
  return Math.round(quantity * unitPrice);
}

/* ============================== Quyết toán cọc ============================== */

export type DepositStatusValue = "held" | "refunded" | "partially_refunded" | "forfeited";

export type Deduction = { amount: number; note: string };

export type Settlement = {
  deposit: number;
  totalDeduction: number;
  /** cọc − khấu trừ (có thể âm) */
  balance: number;
  /** Số tiền hoàn cho khách (≥ 0) */
  refund: number;
  /** Khách còn nợ sau khi trừ hết cọc (≥ 0) */
  owed: number;
  depositStatus: Exclude<DepositStatusValue, "held">;
};

/**
 * Hoàn cọc = cọc − tổng khấu trừ.
 *  - không khấu trừ → refunded (hoàn đủ)
 *  - khấu trừ < cọc → partially_refunded
 *  - khấu trừ ≥ cọc → forfeited (mất cọc; phần vượt = khách còn nợ)
 */
export function computeSettlement(deposit: number, deductions: Deduction[]): Settlement {
  const dep = Math.max(0, Math.round(deposit));
  const totalDeduction = deductions.reduce((s, d) => s + Math.max(0, Math.round(d.amount)), 0);
  const balance = dep - totalDeduction;
  const depositStatus: Settlement["depositStatus"] =
    totalDeduction <= 0 ? "refunded" : totalDeduction < dep ? "partially_refunded" : "forfeited";
  return {
    deposit: dep,
    totalDeduction,
    balance,
    refund: Math.max(0, balance),
    owed: Math.max(0, -balance),
    depositStatus,
  };
}

/** Ghi chú quyết toán dạng văn bản (lưu vào contracts.settlementNote). */
export function settlementNoteText(s: Settlement, deductions: Deduction[], extra?: string | null, fmt: (n: number) => string = String): string {
  const lines: string[] = [];
  lines.push(`Cọc: ${fmt(s.deposit)}`);
  for (const d of deductions) lines.push(`- Khấu trừ ${fmt(Math.round(d.amount))}: ${d.note}`);
  lines.push(`Tổng khấu trừ: ${fmt(s.totalDeduction)}`);
  if (s.owed > 0) lines.push(`Khách còn nợ: ${fmt(s.owed)}`);
  else lines.push(`Hoàn cọc: ${fmt(s.refund)}`);
  if (extra?.trim()) lines.push(`Ghi chú: ${extra.trim()}`);
  return lines.join("\n");
}

/* ============================== Lỗi CSDL ============================== */

/**
 * Nếu lỗi là vi phạm unique của Postgres (23505) → trả tên constraint (hoặc ""), ngược lại null.
 * Drizzle bọc lỗi gốc trong DrizzleQueryError.cause nên phải dò theo chuỗi cause.
 */
export function uniqueViolation(err: unknown): string | null {
  let e: unknown = err;
  for (let i = 0; i < 5 && e && typeof e === "object"; i++) {
    const o = e as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (o.code === "23505") return typeof o.constraint === "string" ? o.constraint : "";
    e = o.cause;
  }
  return null;
}

/* ============================== Phân loại khách ============================== */

export type TenantRentalStatus = "renting" | "left" | "none";

export const TENANT_RENTAL_STATUS: Record<TenantRentalStatus, { label: string; tone: "blue" | "gray" | "amber" }> = {
  renting: { label: "Đang thuê", tone: "blue" },
  left: { label: "Đã rời", tone: "gray" },
  none: { label: "Chưa có HĐ", tone: "amber" },
};

export function tenantRentalStatus(activeContracts: number, totalContracts: number): TenantRentalStatus {
  if (activeContracts > 0) return "renting";
  return totalContracts > 0 ? "left" : "none";
}
