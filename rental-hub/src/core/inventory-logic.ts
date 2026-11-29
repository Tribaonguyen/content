/**
 * Phần thuần (không CSDL) của kho phòng hợp nhất: kiểu dữ liệu + bộ lọc. Dùng được ở client/test.
 */
export type InventoryKind = "room" | "listing";

export type InventoryItem = {
  key: string; // "room:<id>" | "listing:<id>"
  kind: InventoryKind;
  id: string;
  title: string;
  code: string | null;
  sourceLabel: string; // "Nội bộ · CĐT An Phát" | "Nguồn ngoài · Nhà Xinh"
  buildingId: string | null;
  buildingName: string | null;
  partnerId: string | null;
  partnerName: string | null;
  propertyType: string;
  roomType: string;
  areaM2: number | null;
  price: number;
  floorPrice: number | null; // chỉ phòng nội bộ — KHÔNG hiển thị cho khách
  depositAmount: number | null;
  depositMonths: number | null;
  districtOld: string | null;
  wardNew: string | null;
  wardOld: string | null;
  marketZone: string | null;
  addressApprox: string; // phường + quận — được phép hiển thị cho khách
  addressFull: string | null; // địa chỉ chính xác — chỉ nội bộ
  availableFrom: string | null; // YYYY-MM-DD, null = trống sẵn
  availability: "now" | "soon";
  features: Record<string, string | boolean | number | null>;
  commissionPct: number | null;
  commissionEstimate: number | null;
  commissionText: string | null;
  serviceFeeNote: string | null;
  photosUrl: string | null;
  contactNote: string | null; // người dẫn xem — chỉ nội bộ
  salesNote: string | null; // chính sách cho sale — chỉ nội bộ
  note: string | null;
  hold: { id: string; salesId: string; salesName: string; leadId: string | null; expiresAt: Date } | null;
  updatedAt: Date;
};

export type InventoryFilter = {
  q?: string; // tìm mã, tên tòa, địa chỉ, quận (không dấu)
  source?: "all" | "internal" | "external";
  districts?: string[]; // quận cũ (so khớp không dấu, bỏ "Quận ")
  zones?: string[]; // khu vực thị trường
  roomTypes?: string[];
  priceMin?: number;
  priceMax?: number;
  areaMin?: number;
  /** Đặc điểm bắt buộc: { pet: "co", window: "troi" } — so khớp đúng giá trị trong features */
  features?: Record<string, string>;
  /** Trống chậm nhất vào ngày này (YYYY-MM-DD) */
  availableBy?: string;
  hideHeld?: boolean;
  sort?: "price_asc" | "price_desc" | "newest" | "available";
};

/** "Bình Thạnh" → "binh thanh"; "Quận 3" → "quan 3". */
export function foldVietnamese(s: string | null | undefined): string {
  return (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Chuẩn hóa tên quận để so khớp: bỏ tiền tố "quận/q.", "tp", gộp "q3"/"quận 3", "bt"→bình thạnh... */
export function normalizeDistrict(s: string | null | undefined): string {
  let v = foldVietnamese(s).replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
  v = v.replace(/^(quan|q)\s*(\d+)$/, "$2").replace(/^(quan|q)\s+/, "").replace(/^(tp|thanh pho)\s+/, "");
  const alias: Record<string, string> = { bt: "binh thanh", gv: "go vap", pn: "phu nhuan", tb: "tan binh", tp: "tan phu", td: "thu duc", bth: "binh thanh" };
  return alias[v] ?? v;
}

export function matchesInventoryFilter(it: InventoryItem, f: InventoryFilter, today: string): boolean {
  if (f.priceMin != null && it.price < f.priceMin) return false;
  if (f.priceMax != null && it.price > f.priceMax) return false;
  if (f.areaMin != null && (it.areaM2 ?? 0) < f.areaMin) return false;
  if (f.roomTypes?.length && !f.roomTypes.includes(it.roomType)) return false;
  if (f.districts?.length) {
    const d = normalizeDistrict(it.districtOld);
    if (!f.districts.some((x) => normalizeDistrict(x) === d)) return false;
  }
  if (f.zones?.length && !f.zones.includes(it.marketZone ?? "")) return false;
  if (f.availableBy && (it.availableFrom ?? today) > f.availableBy) return false;
  if (f.hideHeld && it.hold) return false;
  if (f.features) {
    for (const [k, v] of Object.entries(f.features)) {
      if (!v) continue;
      if (String(it.features?.[k] ?? "") !== v) return false;
    }
  }
  if (f.q) {
    const q = foldVietnamese(f.q);
    const hay = foldVietnamese([it.title, it.code, it.buildingName, it.addressFull, it.districtOld, it.wardNew, it.wardOld, it.marketZone, it.partnerName].join(" "));
    if (!q.split(" ").every((w) => hay.includes(w))) return false;
  }
  return true;
}
