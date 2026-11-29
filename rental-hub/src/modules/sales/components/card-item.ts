/**
 * Dữ liệu thẻ phòng gửi xuống client component (danh sách kho / gợi ý). Thuần, serializable.
 * Không mang addressFull / floorPrice / contactNote / salesNote — trang danh sách không cần.
 */
import type { InventoryItem } from "@/core/inventory-logic";
import type { MatchReason } from "../matching";

export type CardItem = {
  key: string;
  ref: string; // "room:<id>" | "listing:<id>"
  kind: "room" | "listing";
  id: string;
  title: string;
  sourceLabel: string;
  roomType: string;
  areaM2: number | null;
  price: number;
  addressApprox: string;
  availableFrom: string | null;
  features: Record<string, string | boolean | number | null>;
  commissionEstimate: number | null;
  commissionText: string | null;
  hold: { salesName: string; expiresAt: string; mine: boolean } | null;
  score?: number;
  reasons?: MatchReason[];
};

export function toCardItem(it: InventoryItem, userId: string, match?: { score: number; reasons: MatchReason[] }): CardItem {
  return {
    key: it.key, ref: it.key, kind: it.kind, id: it.id, title: it.title, sourceLabel: it.sourceLabel,
    roomType: it.roomType, areaM2: it.areaM2, price: it.price, addressApprox: it.addressApprox, availableFrom: it.availableFrom,
    features: it.features, commissionEstimate: it.commissionEstimate, commissionText: it.commissionText,
    hold: it.hold ? { salesName: it.hold.salesName, expiresAt: it.hold.expiresAt.toISOString(), mine: it.hold.salesId === userId } : null,
    score: match?.score, reasons: match?.reasons,
  };
}
