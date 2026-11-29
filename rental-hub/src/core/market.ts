import "server-only";
import { and, eq, gte, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { buildings, rooms } from "@/db/schema/core";
import { contracts } from "@/db/schema/customers";
import { externalListings, externalPartners } from "@/db/schema/sources";
import type { SessionUser } from "@/core/auth/session";
import { aggregateMarket, type MarketGroupBy, type MarketPoint, type MarketRow } from "@/core/market-logic";

export type { MarketRow, MarketGroupBy, MarketPoint, PriceStats } from "@/core/market-logic";

/**
 * DỮ LIỆU GIÁ THỊ TRƯỜNG (tổng hợp, ẩn danh) từ 3 nguồn:
 *  - "closed": giá CHỐT thật = tiền phòng của hợp đồng đang hiệu lực (mọi CĐT).
 *  - "asking": giá RAO = giá niêm yết phòng nội bộ đang trống + giá tin nguồn ngoài cập nhật ≤ 180 ngày.
 * Bảo vệ dữ liệu CĐT: người không phải admin không thấy nhóm có < MIN_SAMPLE điểm giá chốt (tránh lộ giá 1 phòng cụ thể).
 * Quyền: "market.view" (người gọi tự kiểm tra).
 */
export const MIN_SAMPLE = 3;

export async function loadMarketPoints(): Promise<MarketPoint[]> {
  const db = await getDb();
  const points: MarketPoint[] = [];
  const closed = await db
    .select({ price: contracts.rentAmount, roomType: rooms.roomType, area: rooms.areaM2, district: buildings.districtOld, zone: buildings.marketZone })
    .from(contracts)
    .innerJoin(rooms, eq(rooms.id, contracts.roomId))
    .innerJoin(buildings, eq(buildings.id, contracts.buildingId))
    .where(and(eq(contracts.status, "active"), isNull(buildings.archivedAt)));
  for (const r of closed) points.push({ kind: "closed", price: r.price, roomType: r.roomType, areaM2: r.area ?? null, districtOld: r.district, marketZone: r.zone });

  const vacant = await db
    .select({ price: rooms.listPrice, roomType: rooms.roomType, area: rooms.areaM2, district: buildings.districtOld, zone: buildings.marketZone })
    .from(rooms)
    .innerJoin(buildings, eq(buildings.id, rooms.buildingId))
    .where(and(inArray(rooms.status, ["vacant", "notice"]), isNull(rooms.archivedAt), isNull(buildings.archivedAt)));
  for (const r of vacant) if (r.price > 0) points.push({ kind: "asking", price: r.price, roomType: r.roomType, areaM2: r.area ?? null, districtOld: r.district, marketZone: r.zone });

  const since = new Date(Date.now() - 180 * 24 * 3600 * 1000);
  const ext = await db
    .select({ price: externalListings.price, roomType: externalListings.roomType, area: externalListings.areaM2, district: externalListings.districtOld, zone: externalListings.marketZone })
    .from(externalListings)
    .innerJoin(externalPartners, eq(externalPartners.id, externalListings.partnerId))
    .where(and(isNull(externalPartners.archivedAt), gte(externalListings.updatedAt, since), inArray(externalListings.status, ["available", "soon", "rented"])));
  for (const r of ext) if (r.price > 0) points.push({ kind: "asking", price: r.price, roomType: r.roomType, areaM2: r.area ?? null, districtOld: r.district, marketZone: r.zone });
  return points;
}

/** Bảng giá theo khu vực × loại phòng. */
export async function marketStats(
  user: SessionUser,
  opts: { groupBy?: MarketGroupBy; district?: string; zone?: string; roomType?: string } = {},
): Promise<MarketRow[]> {
  const rows = aggregateMarket(await loadMarketPoints(), opts.groupBy ?? "district", { district: opts.district, zone: opts.zone, roomType: opts.roomType });
  if (user.role === "admin") return rows;
  // Ẩn TOÀN BỘ đại lượng suy ra từ giá chốt (kể cả giá/m² và % chênh lệch — nếu không sẽ suy ngược được giá 1 phòng)
  return rows.map((r) =>
    r.closed.count > 0 && r.closed.count < MIN_SAMPLE
      ? { ...r, askingVsClosedPct: null, closed: { ...r.closed, hidden: true, p25: null, median: null, p75: null, min: null, max: null, medianPerM2: null } }
      : r,
  );
}

/** Gợi ý giá thuê cho 1 loại phòng ở 1 khu vực (dùng cho Kế hoạch đầu tư, định giá phòng mới). */
export async function suggestRent(
  user: SessionUser,
  q: { district?: string; zone?: string; roomType: string },
): Promise<MarketRow | null> {
  const rows = await marketStats(user, { groupBy: q.zone ? "zone" : "district", district: q.district, zone: q.zone, roomType: q.roomType });
  return rows[0] ?? null;
}
