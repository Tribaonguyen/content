/**
 * MODULE CHỈ SỐ & HÓA ĐƠN — logic thuần (không phụ thuộc server/CSDL).
 * Dùng chung cho server, client (lưới ghi chỉ số, nút sao chép tin nhắn) và test.
 * Tiền luôn là số nguyên VND, làm tròn bằng Math.round.
 */
import type { InvoiceStatus, ServiceKind } from "@/db/schema/billing";
import { daysInMonth, diffDays, formatDate, formatNumber, formatVND, periodLabel, periodRange, shiftPeriod } from "@/core/format";

// ============================================================================
// Hợp đồng có hiệu lực trong kỳ
// ============================================================================

export type BillableContractInput = { status: string; startDate: string; moveOutDate?: string | null };

/**
 * HĐ được lập hóa đơn cho kỳ khi: startDate ≤ cuối kỳ VÀ (chưa trả phòng hoặc ngày trả ≥ đầu kỳ),
 * và (đang hiệu lực, hoặc đã thanh lý với ngày trả phòng nằm trong kỳ).
 */
export function isContractBillable(c: BillableContractInput, period: string): boolean {
  const { start, end } = periodRange(period);
  if (c.startDate > end) return false;
  if (c.moveOutDate && c.moveOutDate < start) return false;
  if (c.status === "active") return true;
  if (c.status === "ended") return !!c.moveOutDate && c.moveOutDate >= start && c.moveOutDate <= end;
  return false;
}

// ============================================================================
// Tính hóa đơn
// ============================================================================

export type InvoiceLineKind = "rent" | "service" | "other" | "discount";

export type ComputeServiceInput = {
  id: string;
  name: string;
  kind: ServiceKind;
  unit: string;
  unitPrice: number;
  active?: boolean;
  sortOrder?: number;
};
export type ComputeContractServiceInput = { serviceId: string; quantity?: number | null; unitPrice?: number | null };
export type ComputeReadingInput = { serviceId: string; previousValue: number; currentValue: number };

export type ComputedLine = {
  kind: InvoiceLineKind;
  serviceId: string | null;
  description: string;
  quantity: number;
  unit: string | null;
  unitPrice: number;
  amount: number;
  meta: Record<string, unknown> | null;
  sortOrder: number;
};

export type ComputeInvoiceInput = {
  period: string;
  building: { prorateRent: boolean };
  contract: { startDate: string; moveOutDate?: string | null; rentAmount: number; occupants: number };
  services: ComputeServiceInput[];
  contractServices: ComputeContractServiceInput[];
  readings: ComputeReadingInput[];
  /** Không tính dịch vụ theo chỉ số (phòng có 2 HĐ trong cùng kỳ: điện nước chỉ tính cho HĐ sau). */
  skipMetered?: boolean;
};

export type MissingReading = { serviceId: string; name: string; reason: "missing" | "invalid" };

export type ComputeInvoiceResult =
  | { ok: true; lines: ComputedLine[]; subtotal: number; discount: number; total: number }
  | { ok: false; error: "missing_readings" | "not_in_period"; message: string; missing: MissingReading[] };

/** Làm tròn số lượng (kWh, m³...) về 2 chữ số thập phân, tránh sai số dấu phẩy động. */
export const round2 = (n: number) => Math.round(n * 100) / 100;

const pad2 = (n: number) => String(n).padStart(2, "0");
/** "2026-11" → "11/2026" */
export const shortPeriod = (period: string) => `${period.slice(5, 7)}/${period.slice(0, 4)}`;

/**
 * Tính các dòng hóa đơn cho 1 hợp đồng trong 1 kỳ.
 *  - Tiền phòng: lẻ ngày nếu vào/ra giữa kỳ và tòa bật prorateRent: round(rent × ngày ở / ngày trong tháng).
 *  - Dịch vụ: metered = (mới − cũ) × giá; per_person = quantity (mặc định số người); per_room = 1; per_unit = quantity.
 *  - Giá = giá riêng của HĐ ?? giá của tòa. Bỏ dòng số lượng 0. Thiếu chỉ số → lỗi (không lập hóa đơn).
 */
export function computeInvoice(input: ComputeInvoiceInput): ComputeInvoiceResult {
  const { period, building, contract } = input;
  const { start, end } = periodRange(period);
  const dim = daysInMonth(period);
  const from = contract.startDate > start ? contract.startDate : start;
  const to = contract.moveOutDate && contract.moveOutDate < end ? contract.moveOutDate : end;
  const days = diffDays(from, to) + 1;
  if (days <= 0) {
    return { ok: false, error: "not_in_period", message: `Hợp đồng không có hiệu lực trong ${periodLabel(period).toLowerCase()}.`, missing: [] };
  }

  const lines: ComputedLine[] = [];
  const partial = days < dim && building.prorateRent;
  const rentAmount = partial ? Math.round((contract.rentAmount * days) / dim) : contract.rentAmount;
  lines.push({
    kind: "rent",
    serviceId: null,
    description: `Tiền phòng ${shortPeriod(period)}${partial ? ` (${days}/${dim} ngày)` : ""}`,
    quantity: 1,
    unit: "tháng",
    unitPrice: rentAmount,
    amount: rentAmount,
    meta: partial ? { days, daysInMonth: dim, from, to, rentAmount: contract.rentAmount } : null,
    sortOrder: 0,
  });

  const svcById = new Map(input.services.map((s) => [s.id, s]));
  const readingBySvc = new Map(input.readings.map((r) => [r.serviceId, r]));
  const missing: MissingReading[] = [];
  const serviceLines: (ComputedLine & { _order: number })[] = [];

  for (const cs of input.contractServices) {
    const svc = svcById.get(cs.serviceId);
    if (!svc || svc.active === false) continue;
    // Quy ước với module Hợp đồng: quantity = 0 nghĩa là dịch vụ đã TẮT cho HĐ này (kể cả dịch vụ theo đồng hồ)
    if (cs.quantity === 0) continue;
    const unitPrice = cs.unitPrice ?? svc.unitPrice;
    let quantity: number;
    let meta: Record<string, unknown> | null = null;
    switch (svc.kind) {
      case "metered": {
        if (input.skipMetered) continue;
        const r = readingBySvc.get(svc.id);
        if (!r) { missing.push({ serviceId: svc.id, name: svc.name, reason: "missing" }); continue; }
        if (!(r.currentValue >= r.previousValue)) { missing.push({ serviceId: svc.id, name: svc.name, reason: "invalid" }); continue; }
        quantity = round2(r.currentValue - r.previousValue);
        meta = { previous: r.previousValue, current: r.currentValue };
        break;
      }
      case "per_person":
        quantity = cs.quantity ?? contract.occupants;
        break;
      case "per_room":
        quantity = 1;
        break;
      case "per_unit":
        quantity = cs.quantity ?? 1;
        break;
      default:
        continue;
    }
    if (!quantity || quantity <= 0) continue;
    serviceLines.push({
      kind: "service",
      serviceId: svc.id,
      description: svc.name,
      quantity,
      unit: svc.unit,
      unitPrice,
      amount: Math.round(quantity * unitPrice),
      meta,
      sortOrder: 0,
      _order: svc.sortOrder ?? 0,
    });
  }

  if (missing.length) {
    return {
      ok: false,
      error: "missing_readings",
      message: `Thiếu chỉ số: ${missing.map((m) => m.name + (m.reason === "invalid" ? " (chỉ số mới nhỏ hơn cũ)" : "")).join(", ")}`,
      missing,
    };
  }

  serviceLines.sort((a, b) => a._order - b._order);
  serviceLines.forEach((l, i) => {
    lines.push({
      kind: l.kind, serviceId: l.serviceId, description: l.description, quantity: l.quantity, unit: l.unit,
      unitPrice: l.unitPrice, amount: l.amount, meta: l.meta, sortOrder: i + 1,
    });
  });
  return { ok: true, lines, ...summarizeLines(lines) };
}

/** Tổng hợp dòng: subtotal = tổng các khoản (trừ giảm trừ); discount = tổng giảm trừ (số dương); total = subtotal − discount. */
export function summarizeLines(lines: { kind: string; amount: number }[]) {
  let subtotal = 0;
  let discount = 0;
  for (const l of lines) {
    if (l.kind === "discount") discount += -l.amount;
    else subtotal += l.amount;
  }
  return { subtotal, discount, total: subtotal - discount };
}

/** Trạng thái hóa đơn (đã phát hành) theo số đã thu. */
export function nextStatus(total: number, paid: number): Extract<InvoiceStatus, "issued" | "partially_paid" | "paid"> {
  if (paid >= total) return "paid";
  if (paid > 0) return "partially_paid";
  return "issued";
}

/** Hạn thanh toán = ngày `dueDay` của tháng sau kỳ (kẹp về ngày cuối tháng). */
export function dueDateFor(period: string, dueDay: number): string {
  const next = shiftPeriod(period, 1);
  const day = Math.min(Math.max(1, Math.floor(dueDay) || 1), daysInMonth(next));
  return `${next}-${pad2(day)}`;
}

/** Mã hóa đơn chuẩn: HD-{mã tòa}-{YYYYMM}-{mã phòng}. */
export function invoiceCodeBase(buildingCode: string, period: string, roomCode: string): string {
  return `HD-${buildingCode}-${period.replace("-", "")}-${roomCode}`;
}

/** Tránh trùng mã: thêm hậu tố -2, -3... (thêm mã vào `taken`). */
export function uniqueInvoiceCode(base: string, taken: Set<string>): string {
  let code = base;
  for (let i = 2; taken.has(code); i++) code = `${base}-${i}`;
  taken.add(code);
  return code;
}

/** Còn nợ (không âm). */
export const remainingOf = (inv: { total: number; paidAmount: number }) => Math.max(0, inv.total - inv.paidAmount);

/** Quá hạn: đã phát hành, còn nợ, hạn < hôm nay. */
export function isOverdue(inv: { status: string; dueDate: string | null; total: number; paidAmount: number }, today: string): boolean {
  return (inv.status === "issued" || inv.status === "partially_paid") && !!inv.dueDate && inv.dueDate < today && inv.total > inv.paidAmount;
}

// ============================================================================
// Chỉ số đồng hồ
// ============================================================================

export const MAX_READING = 9_999_999_999;

/**
 * Đọc chỉ số người dùng gõ: "1234", "1234,5", "1234.56". Tối đa 2 chữ số thập phân.
 * Trả về undefined nếu bỏ trống, null nếu không hợp lệ.
 */
export function parseReading(input: string | number | null | undefined): number | null | undefined {
  if (input === null || input === undefined) return undefined;
  if (typeof input === "number") return Number.isFinite(input) && input >= 0 && input <= MAX_READING ? round2(input) : null;
  const s = input.replace(/\s/g, "");
  if (!s) return undefined;
  const m = s.match(/^(\d+)(?:[.,](\d{1,2}))?$/);
  if (!m) return null;
  const v = Number(m[2] ? `${m[1]}.${m[2]}` : m[1]);
  return v <= MAX_READING ? v : null;
}

/** Hệ số cảnh báo tiêu thụ bất thường. */
export const ABNORMAL_FACTOR = 2.5;

/** Trung bình tiêu thụ các kỳ trước (bỏ qua giá trị không hợp lệ). null nếu chưa có lịch sử. */
export function averageUsage(history: number[]): number | null {
  const valid = history.filter((h) => Number.isFinite(h) && h >= 0);
  if (!valid.length) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

/** Cảnh báo khi tiêu thụ > 2,5 lần trung bình (tối đa 3 kỳ trước). */
export function isAbnormalUsage(usage: number, avg: number | null, factor = ABNORMAL_FACTOR): boolean {
  if (avg === null || avg <= 0) return false;
  return usage > factor * avg;
}

// ============================================================================
// VietQR (EMVCo / NAPAS)
// ============================================================================

/** CRC16-CCITT-FALSE (poly 0x1021, init 0xFFFF), 4 ký tự hex HOA. */
export function crc16ccitt(input: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(input)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Bỏ dấu tiếng Việt. */
export function stripVietnamese(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}

/** Nội dung chuyển khoản: không dấu, chỉ chữ/số/khoảng trắng/gạch, tối đa 25 ký tự. */
export function sanitizeTransferContent(s: string, max = 25): string {
  return stripVietnamese(s).replace(/[^A-Za-z0-9 \-.]/g, " ").replace(/\s+/g, " ").trim().slice(0, max).trim();
}

const tlv = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;

/**
 * Chuỗi VietQR chuyển khoản nhanh 24/7 tới tài khoản (QRIBFTTA).
 * 00=01 · 01=12 · 38={00:A000000727, 01:{00:BIN, 01:STK}, 02:QRIBFTTA} · 53=704 · 54=số tiền · 58=VN · 62={08:nội dung} · 63=CRC
 */
export function buildVietQRPayload(input: { bin: string; accountNo: string; amount?: number | null; addInfo?: string | null }): string {
  const bin = input.bin.trim();
  const accountNo = input.accountNo.replace(/\s/g, "");
  if (!/^\d{6}$/.test(bin)) throw new Error("Mã BIN ngân hàng phải gồm 6 chữ số.");
  if (!/^[0-9A-Za-z]{1,19}$/.test(accountNo)) throw new Error("Số tài khoản không hợp lệ.");
  const beneficiary = tlv("00", bin) + tlv("01", accountNo);
  const merchant = tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");
  let payload = tlv("00", "01") + tlv("01", "12") + tlv("38", merchant) + tlv("53", "704");
  const amount = Math.round(input.amount ?? 0);
  if (amount > 0) payload += tlv("54", String(amount));
  payload += tlv("58", "VN");
  const info = input.addInfo ? sanitizeTransferContent(input.addInfo) : "";
  if (info) payload += tlv("62", tlv("08", info));
  payload += "6304";
  return payload + crc16ccitt(payload);
}

// ============================================================================
// Số tiền bằng chữ
// ============================================================================

const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];

/** Đọc nhóm 3 chữ số. `full` = đọc đủ "không trăm ... linh ..." (nhóm không đứng đầu). */
function readTriple(n: number, full: boolean): string {
  const h = Math.floor(n / 100), t = Math.floor(n / 10) % 10, u = n % 10;
  const out: string[] = [];
  if (full || h > 0) out.push(DIGITS[h], "trăm");
  if (t === 0) {
    if (u > 0) {
      if (full || h > 0) out.push("linh");
      out.push(DIGITS[u]);
    }
  } else if (t === 1) {
    out.push("mười");
    if (u === 5) out.push("lăm");
    else if (u > 0) out.push(DIGITS[u]);
  } else {
    out.push(DIGITS[t], "mươi");
    if (u === 1) out.push("mốt");
    else if (u === 4) out.push("tư");
    else if (u === 5) out.push("lăm");
    else if (u > 0) out.push(DIGITS[u]);
  }
  return out.join(" ");
}

function readBelowBillion(n: number, full: boolean): string {
  const groups = [Math.floor(n / 1_000_000), Math.floor(n / 1_000) % 1_000, n % 1_000];
  const units = ["triệu", "nghìn", ""];
  const parts: string[] = [];
  groups.forEach((g, i) => {
    if (g === 0) return;
    parts.push(readTriple(g, full || parts.length > 0) + (units[i] ? ` ${units[i]}` : ""));
  });
  return parts.join(" ");
}

function readNumber(n: number): string {
  if (n < 1_000_000_000) return readBelowBillion(n, false);
  const high = Math.floor(n / 1_000_000_000);
  const low = n % 1_000_000_000;
  return `${readNumber(high)} tỷ${low > 0 ? ` ${readBelowBillion(low, true)}` : ""}`;
}

/** 5123000 → "Năm triệu một trăm hai mươi ba nghìn đồng". */
export function numberToVietnameseWords(amount: number, unit = "đồng"): string {
  const n = Math.round(Math.abs(amount));
  const body = n === 0 ? "không" : readNumber(n);
  const s = `${amount < 0 && n > 0 ? "âm " : ""}${body}${unit ? ` ${unit}` : ""}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ============================================================================
// Hiển thị dòng hóa đơn, tin nhắn nhắc phí, CSV
// ============================================================================

export type DisplayLine = {
  kind: string;
  description: string;
  quantity: number;
  unit: string | null;
  unitPrice: number;
  amount: number;
  meta: Record<string, unknown> | null;
};

/** Chi tiết phụ của dòng: "1.234 → 1.354 (120 kWh)" / "15/30 ngày" / "2 người × 100.000 ₫". */
export function lineDetail(l: DisplayLine): string {
  const m = l.meta ?? {};
  if (l.kind === "service" && typeof m.previous === "number" && typeof m.current === "number") {
    return `${formatNumber(m.previous)} → ${formatNumber(m.current)} (${formatNumber(l.quantity)} ${l.unit ?? ""})`.replace(" )", ")");
  }
  if (l.kind === "rent" && typeof m.days === "number") {
    const range = typeof m.from === "string" && typeof m.to === "string" ? ` · ${formatDate(m.from)}–${formatDate(m.to)}` : "";
    return `Ở ${m.days}/${m.daysInMonth} ngày${typeof m.rentAmount === "number" ? ` · giá ${formatVND(m.rentAmount)}/tháng` : ""}${range}`;
  }
  if (l.kind === "service" && (l.quantity !== 1 || (l.unit && l.unit !== "phòng"))) {
    return `${formatNumber(l.quantity)} ${l.unit ?? ""} × ${formatVND(l.unitPrice)}`.replace("  ", " ");
  }
  return "";
}

/** Nội dung tin nhắn nhắc phí gửi Zalo. */
export function buildReminderMessage(input: {
  buildingName: string;
  roomCode: string;
  period: string;
  tenantName?: string | null;
  lines: DisplayLine[];
  total: number;
  paidAmount: number;
  dueDate: string | null;
  code: string;
  bank?: { name: string; accountNo: string; accountName?: string | null } | null;
}): string {
  const out: string[] = [];
  out.push(`THÔNG BÁO TIỀN PHÒNG ${periodLabel(input.period).toUpperCase()}`);
  out.push(`Phòng ${input.roomCode} – ${input.buildingName}`);
  if (input.tenantName) out.push(`Khách thuê: ${input.tenantName}`);
  out.push("");
  for (const l of input.lines) {
    const m = l.meta ?? {};
    let detail = "";
    if (l.kind === "service" && typeof m.previous === "number" && typeof m.current === "number") {
      detail = ` (${formatNumber(m.previous)} → ${formatNumber(m.current)}: ${formatNumber(l.quantity)} ${l.unit ?? ""})`.replace(" )", ")");
    } else if (l.kind === "service" && l.quantity !== 1) {
      detail = ` (${formatNumber(l.quantity)} ${l.unit ?? ""})`.replace(" )", ")");
    }
    out.push(`- ${l.description}${detail}: ${formatVND(l.amount)}`);
  }
  out.push("");
  out.push(`TỔNG CỘNG: ${formatVND(input.total)}`);
  if (input.paidAmount > 0) {
    out.push(`Đã thanh toán: ${formatVND(input.paidAmount)}`);
    out.push(`CÒN PHẢI TRẢ: ${formatVND(Math.max(0, input.total - input.paidAmount))}`);
  }
  if (input.dueDate) out.push(`Hạn thanh toán: ${formatDate(input.dueDate)}`);
  if (input.bank) {
    out.push("");
    out.push(`Chuyển khoản: ${input.bank.name} – STK ${input.bank.accountNo}${input.bank.accountName ? ` – ${input.bank.accountName}` : ""}`);
  }
  out.push(`Nội dung CK: ${input.code}`);
  out.push("");
  out.push("Anh/chị vui lòng thanh toán đúng hạn. Xin cảm ơn!");
  return out.join("\n");
}

/** CSV chuẩn RFC 4180, có BOM UTF-8 để Excel đọc đúng tiếng Việt. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return "";
    let s = String(v);
    // Chặn công thức Excel (CSV injection)
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}
