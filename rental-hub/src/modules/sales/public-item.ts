/**
 * Dữ liệu mặt hàng ĐƯỢC PHÉP đưa ra trang công khai /s/[token].
 * BẮT BUỘC mọi mặt hàng hiển thị cho khách đi qua toPublicItem() — dựng object mới theo DANH SÁCH TRẮNG,
 * không spread InventoryItem. Cấm: addressFull, floorPrice, contactNote, salesNote, commission*, partnerName/partnerId,
 * hold, buildingName/title/code/sourceLabel (có thể chứa địa chỉ chính xác hoặc tên đối tác/CĐT), note nội bộ, id nội bộ.
 */
import type { InventoryItem } from "@/core/inventory-logic";
import { ROOM_FEATURES } from "@/core/labels";

export type PublicItem = {
  /** Mã tham chiếu công khai = share_items.id (không lộ id phòng/tin nội bộ). */
  ref: string;
  roomType: string;
  propertyType: string;
  areaM2: number | null;
  price: number;
  depositAmount: number | null;
  addressApprox: string;
  availableFrom: string | null;
  availability: "now" | "soon";
  features: Record<string, string>;
  serviceFeeNote: string | null;
  photosUrl: string | null;
};

/** Danh sách trường được phép (dùng cho test). */
export const PUBLIC_ITEM_FIELDS = [
  "ref", "roomType", "propertyType", "areaM2", "price", "depositAmount", "addressApprox",
  "availableFrom", "availability", "features", "serviceFeeNote", "photosUrl",
] as const satisfies readonly (keyof PublicItem)[];

/** Chỉ giữ đặc điểm có key/giá trị đã biết (tránh dữ liệu nhập lạ lọt ra ngoài). */
function safeFeatures(features: InventoryItem["features"]): Record<string, string> {
  const out: Record<string, string> = {};
  const defs = ROOM_FEATURES as Record<string, { options: Record<string, string> }>;
  for (const [k, def] of Object.entries(defs)) {
    const v = features?.[k];
    if (v === null || v === undefined) continue;
    const s = String(v);
    if (def.options[s]) out[k] = s;
  }
  return out;
}

/** Chỉ cho phép link http(s) (chặn javascript:, data:...). */
function safeUrl(u: string | null): string | null {
  if (!u) return null;
  const s = u.trim();
  return /^https?:\/\/[^\s]+$/i.test(s) ? s : null;
}

export function toPublicItem(item: InventoryItem, ref: string): PublicItem {
  return {
    ref,
    roomType: item.roomType,
    propertyType: item.propertyType,
    areaM2: item.areaM2,
    price: item.price,
    depositAmount: item.depositAmount,
    addressApprox: item.addressApprox,
    availableFrom: item.availableFrom,
    availability: item.availability,
    features: safeFeatures(item.features),
    serviceFeeNote: item.serviceFeeNote,
    photosUrl: safeUrl(item.photosUrl),
  };
}
