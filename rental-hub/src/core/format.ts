/**
 * Định dạng & chuyển đổi dùng chung (thuần, chạy được cả client/server/test).
 * Múi giờ nghiệp vụ: Asia/Ho_Chi_Minh.
 */

const vnd = new Intl.NumberFormat("vi-VN");

/** 4100000 → "4.100.000 ₫" */
export function formatVND(amount: number | null | undefined, withSymbol = true): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return "—";
  return withSymbol ? `${vnd.format(Math.round(amount))} ₫` : vnd.format(Math.round(amount));
}

/** 4100000 → "4,1tr" (hiển thị gọn trên thẻ phòng) */
export function formatVNDShort(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return "—";
  if (Math.abs(amount) >= 1_000_000) {
    const v = amount / 1_000_000;
    return `${Number.isInteger(v) ? v : v.toFixed(v * 10 === Math.round(v * 10) ? 1 : 2).replace(".", ",")}tr`;
  }
  if (Math.abs(amount) >= 1_000) return `${Math.round(amount / 1_000)}k`;
  return String(amount);
}

/** Số lượng (kWh, m³...) — tối đa 2 chữ số thập phân. */
export function formatNumber(n: number | null | undefined, maxFraction = 2): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: maxFraction }).format(n);
}

/**
 * Đọc số tiền người Việt hay gõ: "4tr1" → 4.100.000; "3tr280" → 3.280.000; "4,5tr" → 4.500.000;
 * "4.100.000" / "4,100,000" / "4100000" → 4.100.000; "500k" → 500.000. Không đọc được → null.
 */
export function parseMoney(input: string | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  let s = String(input).toLowerCase().replace(/\s|₫|đ|vnd|vnđ/g, "");
  if (!s) return null;
  const tr = s.match(/^(\d+)(?:[.,](\d+))?(tr|triệu|trieu|m)(\d*)$/);
  if (tr) {
    const whole = Number(tr[1]);
    if (tr[2]) return Math.round(Number(`${tr[1]}.${tr[2]}`) * 1_000_000);
    const tail = tr[4];
    if (!tail) return whole * 1_000_000;
    // "4tr1" = 4,1tr ; "3tr280" = 3.280.000 ; "4tr05" = 4.050.000
    const frac = Number(tail.padEnd(3, "0").slice(0, 3)) * 1_000;
    return whole * 1_000_000 + frac;
  }
  const k = s.match(/^(\d+(?:[.,]\d+)?)k$/);
  if (k) return Math.round(Number(k[1].replace(",", ".")) * 1_000);
  // Bỏ dấu phân cách nghìn
  s = s.replace(/[.,](?=\d{3}(\D|$))/g, "");
  if (!/^-?\d+$/.test(s)) return null;
  return Number(s);
}

const TZ = "Asia/Ho_Chi_Minh";

/** Ngày hôm nay theo giờ VN dạng YYYY-MM-DD. */
export function todayISO(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** "2026-11-28" hoặc Date → "28/11/2026" */
export function formatDate(d: string | Date | null | undefined): string {
  if (!d) return "—";
  if (typeof d === "string") {
    const m = d.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    d = new Date(d);
  }
  return new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}

/** Date → "28/11/2026 14:05" */
export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(date);
}

/** Kỳ hiện tại YYYY-MM theo giờ VN. */
export function currentPeriod(now = new Date()): string {
  return todayISO(now).slice(0, 7);
}

export function isValidPeriod(p: string | null | undefined): p is string {
  return !!p && /^\d{4}-(0[1-9]|1[0-2])$/.test(p);
}

/** "2026-11" → "Tháng 11/2026" */
export function periodLabel(period: string): string {
  const [y, m] = period.split("-");
  return `Tháng ${Number(m)}/${y}`;
}

export function shiftPeriod(period: string, deltaMonths: number): string {
  const [y, m] = period.split("-").map(Number);
  const idx = y * 12 + (m - 1) + deltaMonths;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  return `${ny}-${String(nm).padStart(2, "0")}`;
}

export function daysInMonth(period: string): number {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Ngày đầu/cuối kỳ dạng YYYY-MM-DD. */
export function periodRange(period: string): { start: string; end: string } {
  return { start: `${period}-01`, end: `${period}-${String(daysInMonth(period)).padStart(2, "0")}` };
}

/** Số ngày giữa 2 ngày ISO (b - a), tính theo ngày lịch. */
export function diffDays(a: string, b: string): number {
  const ta = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const tb = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  return Math.round((tb - ta) / 86_400_000);
}

/** Cộng ngày vào ngày ISO. */
export function addDays(iso: string, days: number): string {
  const t = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Cộng tháng vào ngày ISO (kẹp ngày cuối tháng). */
export function addMonths(iso: string, months: number): string {
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10);
  const idx = y * 12 + (m - 1) + months;
  const ny = Math.floor(idx / 12), nm = (idx % 12) + 1;
  const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, dim)).padStart(2, "0")}`;
}
