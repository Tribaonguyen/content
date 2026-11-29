import { describe, expect, it } from "vitest";
import type { MarketRow, PriceStats } from "@/core/market-logic";
import { daysSince, freshnessOf, groupByArea, isStale, listingMatches, valuation } from "./logic";

const stats = (o: Partial<PriceStats> = {}): PriceStats => ({ count: 0, min: null, p25: null, median: null, p75: null, max: null, medianPerM2: null, ...o });
const row = (o: Partial<MarketRow> = {}): MarketRow => ({ area: "Bình Thạnh", roomType: "studio", closed: stats(), asking: stats(), askingVsClosedPct: null, ...o });

describe("độ tươi dữ liệu đối tác", () => {
  const now = new Date("2026-11-29T10:00:00Z");
  it("lấy mốc mới nhất; > 14 ngày hoặc chưa có → cảnh báo", () => {
    const a = new Date("2026-11-01T00:00:00Z"), b = new Date("2026-11-20T00:00:00Z");
    expect(freshnessOf(a, b)).toEqual(b);
    expect(freshnessOf(null, null)).toBeNull();
    expect(daysSince(b, now)).toBe(9);
    expect(isStale(b, now)).toBe(false);
    expect(isStale(a, now)).toBe(true);
    expect(isStale(null, now)).toBe(true);
  });
});

describe("lọc tin", () => {
  const l = { districtOld: "Bình Thạnh", externalCode: "G03", address: "12/3 Xô Viết Nghệ Tĩnh, Bình Thạnh", buildingName: null, wardNew: null, wardOld: null, note: null, partnerName: "Nhà Xinh" };
  it("quận viết tắt + từ khóa không dấu", () => {
    expect(listingMatches(l, { district: "BT", q: "xo viet g03" })).toBe(true);
    expect(listingMatches(l, { district: "Q.3" })).toBe(false);
    expect(listingMatches(l, { q: "nha xinh" })).toBe(true);
    expect(listingMatches(l, { q: "dien bien phu" })).toBe(false);
  });
});

describe("định giá nhanh", () => {
  it("ưu tiên giá chốt (≥ 3 HĐ), có ước tính theo m²", () => {
    const v = valuation(row({ closed: stats({ count: 5, p25: 4_000_000, median: 4_500_000, p75: 5_000_000, medianPerM2: 200_000 }), asking: stats({ count: 3, median: 5_000_000 }), askingVsClosedPct: 11.1 }), 22);
    expect(v).toMatchObject({ basis: "closed", low: 4_000_000, mid: 4_500_000, high: 5_000_000, count: 5, byArea: 4_400_000, askingVsClosedPct: 11.1 });
  });
  it("giá chốt bị ẩn / quá ít → dùng giá rao; không có gì → null", () => {
    const v = valuation(row({ closed: stats({ count: 2, hidden: true }), asking: stats({ count: 4, p25: 5_000_000, median: 5_500_000, p75: 6_000_000 }) }));
    expect(v).toMatchObject({ basis: "asking", mid: 5_500_000, byArea: null });
    expect(valuation(row()).basis).toBeNull();
    expect(valuation(null).basis).toBeNull();
  });
  it("gom theo khu vực cho thẻ điện thoại", () => {
    const g = groupByArea([row(), row({ roomType: "1pn" }), row({ area: "Quận 3" })]);
    expect(g.map((x) => [x.area, x.rows.length])).toEqual([["Bình Thạnh", 2], ["Quận 3", 1]]);
  });
});
