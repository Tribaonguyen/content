/**
 * Logic thuần của module Nguồn nhà ngoài & Thị trường (nhãn, độ "tươi" dữ liệu đối tác, bộ lọc tin, định giá nhanh).
 */
import type { Tone } from "@/core/labels";
import type { MarketRow, PriceStats } from "@/core/market-logic";
import { foldVietnamese, normalizeDistrict } from "@/core/inventory-logic";
import type { ImportAction } from "./normalize";

export const IMPORT_ACTION: Record<ImportAction, { label: string; tone: Tone }> = {
  create: { label: "Tạo mới", tone: "green" },
  update: { label: "Cập nhật", tone: "blue" },
  skip: { label: "Bỏ qua", tone: "gray" },
  review: { label: "Cần duyệt", tone: "amber" },
};

export const BATCH_STATUS: Record<string, { label: string; tone: Tone }> = {
  preview: { label: "Chờ xác nhận", tone: "amber" },
  committed: { label: "Đã nhập", tone: "green" },
  cancelled: { label: "Đã hủy", tone: "gray" },
};

/** Đối tác quá số ngày này chưa cập nhật → cảnh báo. */
export const STALE_DAYS = 14;
const DAY = 86_400_000;

/** Mốc dữ liệu mới nhất của đối tác = max(lần nhập gần nhất, lần cuối tin xuất hiện). */
export function freshnessOf(lastImportAt: Date | null | undefined, lastSeenAt: Date | null | undefined): Date | null {
  const ts = [lastImportAt, lastSeenAt].filter((d): d is Date => d instanceof Date && !Number.isNaN(+d)).map((d) => +d);
  return ts.length ? new Date(Math.max(...ts)) : null;
}

export function daysSince(d: Date | null | undefined, now = new Date()): number | null {
  if (!d) return null;
  return Math.max(0, Math.floor((+now - +d) / DAY));
}

export function isStale(d: Date | null | undefined, now = new Date(), days = STALE_DAYS): boolean {
  const n = daysSince(d, now);
  return n === null || n > days;
}

export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Lọc tin theo quận (so khớp không dấu, viết tắt) + từ khóa không dấu (mã, địa chỉ, tòa, đối tác, ghi chú). */
export function listingMatches(
  l: { districtOld: string | null; externalCode: string | null; address: string | null; buildingName: string | null; wardNew: string | null; wardOld: string | null; note: string | null; partnerName?: string | null },
  f: { district?: string; q?: string },
): boolean {
  if (f.district && normalizeDistrict(f.district) !== normalizeDistrict(l.districtOld)) return false;
  if (f.q) {
    const q = foldVietnamese(f.q);
    const hay = foldVietnamese([l.externalCode, l.address, l.buildingName, l.districtOld, l.wardNew, l.wardOld, l.note, l.partnerName].join(" "));
    if (!q.split(" ").every((w) => hay.includes(w))) return false;
  }
  return true;
}

// ============================================================================
// Giá thị trường
// ============================================================================

/** Gom các dòng thị trường theo khu vực (dùng cho thẻ trên điện thoại). */
export function groupByArea(rows: MarketRow[]): { area: string; rows: MarketRow[] }[] {
  const map = new Map<string, MarketRow[]>();
  for (const r of rows) {
    const list = map.get(r.area) ?? [];
    list.push(r);
    map.set(r.area, list);
  }
  return [...map.entries()].map(([area, list]) => ({ area, rows: list }));
}

const usable = (s: PriceStats, min: number) => !s.hidden && s.count >= min && s.median !== null;

export type Valuation = {
  basis: "closed" | "asking" | null;
  low: number | null;
  mid: number | null;
  high: number | null;
  count: number;
  /** Theo diện tích: trung vị giá/m² × diện tích (làm tròn 50.000đ). */
  byArea: number | null;
  /** Giá rao cao hơn giá chốt bao nhiêu % (để biết mặc cả). */
  askingVsClosedPct: number | null;
};

const round50k = (v: number) => Math.round(v / 50_000) * 50_000;

/** Định giá nhanh: ưu tiên giá CHỐT (≥ 3 HĐ), thiếu thì dùng giá RAO. */
export function valuation(row: MarketRow | null, areaM2?: number | null, minClosed = 3): Valuation {
  const empty: Valuation = { basis: null, low: null, mid: null, high: null, count: 0, byArea: null, askingVsClosedPct: null };
  if (!row) return empty;
  const basis = usable(row.closed, minClosed) ? "closed" : usable(row.asking, 1) ? "asking" : null;
  const diff = row.closed.hidden ? null : row.askingVsClosedPct;
  if (!basis) return { ...empty, askingVsClosedPct: diff };
  const s = row[basis];
  const perM2 = s.medianPerM2 ?? (basis === "closed" ? row.asking.medianPerM2 : null); // asking không dùng medianPerM2 của nhóm chốt bị ẩn
  return {
    basis,
    low: s.p25,
    mid: s.median,
    high: s.p75,
    count: s.count,
    byArea: areaM2 && areaM2 > 0 && perM2 ? round50k(perM2 * areaM2) : null,
    askingVsClosedPct: diff,
  };
}

/** Đọc searchParams (Next 16: giá trị có thể là mảng). */
export type SearchParams = Record<string, string | string[] | undefined>;
export const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
