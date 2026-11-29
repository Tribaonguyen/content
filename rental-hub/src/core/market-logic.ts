/** Phần thuần của dữ liệu thị trường: phân vị, gom nhóm. */
import { normalizeDistrict } from "@/core/inventory-logic";

export type MarketPoint = {
  kind: "closed" | "asking";
  price: number;
  roomType: string;
  areaM2: number | null;
  districtOld: string | null;
  marketZone: string | null;
};

export type PriceStats = {
  count: number;
  min: number | null;
  p25: number | null;
  median: number | null;
  p75: number | null;
  max: number | null;
  /** Giá trung vị / m² (nếu có diện tích) */
  medianPerM2: number | null;
  hidden?: boolean; // bị ẩn vì quá ít mẫu
};

export type MarketGroupBy = "district" | "zone";

export type MarketRow = {
  area: string; // tên quận hoặc khu vực thị trường (hiển thị)
  roomType: string;
  closed: PriceStats; // giá chốt (HĐ đang hiệu lực)
  asking: PriceStats; // giá rao (phòng trống + nguồn ngoài)
  /** Chênh lệch giá rao so với giá chốt (trung vị), %: dương = rao cao hơn chốt */
  askingVsClosedPct: number | null;
};

/** Phân vị tuyến tính (giống PERCENTILE.INC của Excel). */
export function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo));
}

export function priceStats(points: MarketPoint[]): PriceStats {
  const prices = points.map((p) => p.price).sort((a, b) => a - b);
  const perM2 = points.filter((p) => p.areaM2 && p.areaM2 > 0).map((p) => p.price / (p.areaM2 as number)).sort((a, b) => a - b);
  return {
    count: prices.length,
    min: prices[0] ?? null,
    p25: percentile(prices, 0.25),
    median: percentile(prices, 0.5),
    p75: percentile(prices, 0.75),
    max: prices.at(-1) ?? null,
    medianPerM2: percentile(perM2, 0.5),
  };
}

export function aggregateMarket(
  points: MarketPoint[],
  groupBy: MarketGroupBy,
  only: { district?: string; zone?: string; roomType?: string } = {},
): MarketRow[] {
  const groups = new Map<string, { area: string; roomType: string; pts: MarketPoint[] }>();
  for (const p of points) {
    const areaRaw = groupBy === "zone" ? p.marketZone : p.districtOld;
    if (!areaRaw) continue;
    if (only.roomType && p.roomType !== only.roomType) continue;
    if (only.district && normalizeDistrict(only.district) !== normalizeDistrict(p.districtOld)) continue;
    if (only.zone && only.zone !== p.marketZone) continue;
    const areaKey = groupBy === "zone" ? areaRaw : normalizeDistrict(areaRaw);
    const key = `${areaKey}|${p.roomType}`;
    const g = groups.get(key) ?? { area: areaRaw.trim(), roomType: p.roomType, pts: [] };
    g.pts.push(p);
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => {
      const closed = priceStats(g.pts.filter((p) => p.kind === "closed"));
      const asking = priceStats(g.pts.filter((p) => p.kind === "asking"));
      const askingVsClosedPct = closed.median && asking.median ? Math.round(((asking.median - closed.median) / closed.median) * 1000) / 10 : null;
      return { area: g.area, roomType: g.roomType, closed, asking, askingVsClosedPct };
    })
    .sort((a, b) => a.area.localeCompare(b.area, "vi") || a.roomType.localeCompare(b.roomType));
}
