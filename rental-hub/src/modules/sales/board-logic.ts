/**
 * BẢNG HÀNG — phần thuần (không CSDL, dùng được ở client/test):
 *  - trạng thái ô phòng & gom phòng theo tầng (sơ đồ phòng),
 *  - gom kho phòng thành thẻ tòa / thẻ nguồn ngoài,
 *  - đọc/ghi form chính sách sale,
 *  - sinh tin Zalo (bản nhóm sale & bản khách) và tin "Thông báo cập nhật".
 */
import type { SalesPolicy } from "@/db/schema/core";
import { formatVNDShort } from "@/core/format";
import { foldVietnamese, type InventoryItem } from "@/core/inventory-logic";
import { ROOM_TYPES } from "@/core/labels";

/* ============================== Ô phòng & sơ đồ tầng ============================== */

/** vacant = Trống · soon = Sắp trống · held = Đang giữ/Book chờ · occupied = Đã thuê · maintenance = Bảo trì */
export type CellState = "vacant" | "soon" | "held" | "occupied" | "maintenance";

export const CELL_STATES: Record<CellState, { label: string; short: string }> = {
  vacant: { label: "Trống", short: "Trống" },
  soon: { label: "Sắp trống", short: "Sắp trống" },
  held: { label: "Đang giữ / Book chờ", short: "Đang giữ" },
  occupied: { label: "Đã thuê", short: "Đã thuê" },
  maintenance: { label: "Bảo trì", short: "Bảo trì" },
};

/** Thứ tự ưu tiên: bảo trì > đã thuê > đang giữ (reserved hoặc lock còn hạn) > sắp trống > trống. */
export function cellState(room: { status: string; availableFrom: string | null }, hasActiveHold: boolean, today: string): CellState {
  if (room.status === "maintenance") return "maintenance";
  if (room.status === "occupied") return "occupied";
  if (room.status === "reserved" || hasActiveHold) return "held";
  if (room.status === "notice") return room.availableFrom && room.availableFrom > today ? "soon" : "vacant";
  return "vacant";
}

/** Ô bán được (sale gửi khách / lock được). */
export const isSellableState = (s: CellState) => s === "vacant" || s === "soon";

export type FloorCell = {
  id: string;
  code: string;
  floor: number;
  roomType: string;
  price: number;
  areaM2: number | null;
  depositAmount: number;
  availableFrom: string | null;
  features: Record<string, string | boolean | number | null>;
  state: CellState;
  hold: { id: string; salesId: string; salesName: string; expiresAt: string } | null;
};

/** So sánh mã phòng tự nhiên: "102" < "110", "G01" < "G10". */
export function compareRoomCode(a: string, b: string) {
  return a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
}

/** Gom ô theo tầng — tầng cao ở trên (giống bảng tính sơ đồ phòng). */
export function groupByFloor<T extends { floor: number; code: string }>(cells: T[]): { floor: number; label: string; cells: T[] }[] {
  const m = new Map<number, T[]>();
  for (const c of cells) {
    const arr = m.get(c.floor) ?? [];
    arr.push(c);
    m.set(c.floor, arr);
  }
  return [...m.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([floor, arr]) => ({ floor, label: floorLabel(floor), cells: arr.sort((x, y) => compareRoomCode(x.code, y.code)) }));
}

export function floorLabel(floor: number) {
  return floor <= 0 ? "Trệt" : `Tầng ${floor}`;
}

export function countStates(cells: { state: CellState }[]): Record<CellState, number> {
  const out: Record<CellState, number> = { vacant: 0, soon: 0, held: 0, occupied: 0, maintenance: 0 };
  for (const c of cells) out[c.state]++;
  return out;
}

/** Icon nhỏ trên ô: ban công / giếng trời / cửa sổ trời. */
export function cellBadges(features: Record<string, unknown> | null | undefined): ("balcony" | "skylight" | "window")[] {
  const out: ("balcony" | "skylight" | "window")[] = [];
  if (!features) return out;
  if (features.balcony === "co") out.push("balcony");
  if (features.window === "gieng_troi") out.push("skylight");
  else if (features.window === "troi") out.push("window");
  return out;
}

/* ============================== Hoa hồng ============================== */

/** "HH 50–80%" từ bậc hoa hồng; không có → % cũ; không có gì → null. */
export function commissionChip(policy: SalesPolicy | null | undefined, legacyPct?: number | null): string | null {
  const pcts = (policy?.commissionTiers ?? []).map((t) => t.pct).filter((n) => Number.isFinite(n));
  if (pcts.length) {
    const lo = Math.min(...pcts), hi = Math.max(...pcts);
    return lo === hi ? `HH ${lo}%` : `HH ${lo}–${hi}%`;
  }
  return legacyPct != null ? `HH ${legacyPct}%` : null;
}

/* ============================== Thẻ bảng hàng ============================== */

export type BoardCard = {
  key: string;
  kind: "building" | "external";
  href: string;
  title: string;
  area: string; // quận cũ · phường
  count: number; // phòng bán được (không tính đang giữ)
  soonCount: number; // trong đó sắp trống
  heldCount: number;
  minPrice: number | null;
  commission: string | null;
  updatedAt: Date;
  buildingId: string | null;
  partnerId: string | null;
  sourceLabel: string;
};

/** Khóa nhóm tin nguồn ngoài: cùng đối tác + cùng địa chỉ (không dấu). */
export function externalGroupKey(it: Pick<InventoryItem, "partnerId" | "buildingName" | "addressFull" | "id">): string {
  const addr = foldVietnamese(it.buildingName ?? it.addressFull ?? "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return addr || it.id;
}

export function externalGroupHref(partnerId: string, addrKey: string) {
  return `/sales/board/nguon/${partnerId}?a=${encodeURIComponent(addrKey)}`;
}

export function areaLabel(it: { districtOld: string | null; wardOld?: string | null; wardNew?: string | null }) {
  const d = it.districtOld ? (/^\d+$/.test(it.districtOld.trim()) ? `Quận ${it.districtOld.trim()}` : it.districtOld) : null;
  return [d, it.wardOld ?? it.wardNew].filter(Boolean).join(" · ");
}

/**
 * Gom mặt hàng (đã lọc phạm vi) thành thẻ: phòng nội bộ theo tòa, nguồn ngoài theo đối tác + địa chỉ.
 * Sắp xếp: nhiều phòng trống trước, rồi mới cập nhật trước.
 */
export function buildBoardCards(
  items: InventoryItem[],
  opts: { today: string; commissionOf?: (buildingId: string) => string | null },
): BoardCard[] {
  const m = new Map<string, BoardCard>();
  for (const it of items) {
    const isRoom = it.kind === "room" && it.buildingId;
    const key = isRoom ? `b:${it.buildingId}` : `x:${it.partnerId}:${externalGroupKey(it)}`;
    let c = m.get(key);
    if (!c) {
      c = {
        key,
        kind: isRoom ? "building" : "external",
        href: isRoom ? `/sales/board/${it.buildingId}` : externalGroupHref(it.partnerId ?? "", externalGroupKey(it)),
        title: isRoom ? it.buildingName ?? it.title : it.buildingName ?? it.addressApprox ?? "Nguồn ngoài",
        area: areaLabel(it),
        count: 0, soonCount: 0, heldCount: 0, minPrice: null,
        commission: isRoom ? opts.commissionOf?.(it.buildingId!) ?? (it.commissionPct != null ? `HH ${it.commissionPct}%` : null) : shortCommission(it.commissionText, it.commissionPct),
        updatedAt: it.updatedAt,
        buildingId: isRoom ? it.buildingId : null,
        partnerId: isRoom ? null : it.partnerId,
        sourceLabel: isRoom ? "Nội bộ" : it.partnerName ?? "Nguồn ngoài",
      };
      m.set(key, c);
    }
    if (it.hold) c.heldCount++;
    else {
      c.count++;
      if (it.availability === "soon") c.soonCount++;
      c.minPrice = c.minPrice == null ? it.price : Math.min(c.minPrice, it.price);
    }
    if (+it.updatedAt > +c.updatedAt) c.updatedAt = it.updatedAt;
  }
  return [...m.values()].sort((a, b) => b.count - a.count || +b.updatedAt - +a.updatedAt);
}

function shortCommission(text: string | null, pct: number | null): string | null {
  if (text) {
    const m = text.match(/(\d+)\s*(?:[–-]\s*(\d+))?\s*%/);
    if (m) return m[2] ? `HH ${m[1]}–${m[2]}%` : `HH ${m[1]}%`;
  }
  return pct != null ? `HH ${pct}%` : null;
}

/** "3 phòng trống · từ 4,3tr" */
export function cardSummary(c: Pick<BoardCard, "count" | "minPrice">) {
  if (!c.count) return "Hết phòng trống";
  return `${c.count} phòng trống${c.minPrice != null ? ` · từ ${formatVNDShort(c.minPrice)}` : ""}`;
}

/** Khoảng giá cho chip lọc. */
export const PRICE_BANDS = [
  { id: "lt3", label: "< 3tr", max: 2_999_999 },
  { id: "3-5", label: "3–5tr", min: 3_000_000, max: 5_000_000 },
  { id: "5-7", label: "5–7tr", min: 5_000_000, max: 7_000_000 },
  { id: "gt7", label: "> 7tr", min: 7_000_001 },
] as const satisfies readonly { id: string; label: string; min?: number; max?: number }[];

export const BOARD_ROOM_TYPES = [
  { id: "phong_tro", label: "Phòng trọ", types: ["phong_tro", "sleepbox"] },
  { id: "studio", label: "Studio", types: ["studio", "gac_lung"] },
  { id: "1pn", label: "1PN", types: ["1pn", "duplex"] },
  { id: "2pn", label: "2PN+", types: ["2pn", "nguyen_can"] },
] as const;

export function priceBand(id: string | undefined) {
  return PRICE_BANDS.find((b) => b.id === id) as { id: string; label: string; min?: number; max?: number } | undefined;
}
export function roomTypeGroup(id: string | undefined) {
  return BOARD_ROOM_TYPES.find((b) => b.id === id);
}

/* ============================== Form chính sách ============================== */

export type PolicyForm = {
  fees: string; amenities: string; furniture: string; deposit: string; occupancy: string; rules: string; commission: string; note: string;
};

const lines = (s: string | undefined | null) => (s ?? "").split(/\r?\n/).map((l) => l.replace(/^[-•*+]\s*/, "").trim()).filter(Boolean);
const uniq = (arr: string[]) => arr.filter((x, i) => arr.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i);

export type PolicyParseResult = { policy: SalesPolicy; errors: Partial<Record<keyof PolicyForm, string>> };

/**
 * Đọc form chính sách: danh sách = mỗi dòng 1 mục; phí = "Tên | Giá"; hoa hồng = "6 tháng | 50".
 * Trường trống bị bỏ (không lưu khóa rỗng).
 */
export function parsePolicyForm(f: Partial<PolicyForm>): PolicyParseResult {
  const errors: PolicyParseResult["errors"] = {};
  const policy: SalesPolicy = {};

  const fees: { label: string; price: string }[] = [];
  for (const l of lines(f.fees)) {
    const i = l.indexOf("|");
    const label = (i >= 0 ? l.slice(0, i) : l).trim();
    const price = (i >= 0 ? l.slice(i + 1) : "").trim();
    if (!label || !price) { errors.fees = `Dòng "${l}" cần dạng "Tên | Giá" (vd: Điện | 4.000đ/kWh)`; continue; }
    if (label.length > 80 || price.length > 80) { errors.fees = "Mỗi tên/giá tối đa 80 ký tự"; continue; }
    fees.push({ label, price });
  }
  if (fees.length > 20) errors.fees = "Tối đa 20 dòng phí";
  if (fees.length) policy.fees = fees.slice(0, 20);

  const list = (key: "amenities" | "furniture" | "rules") => {
    const arr = uniq(lines(f[key]));
    if (arr.some((x) => x.length > 120)) errors[key] = "Mỗi dòng tối đa 120 ký tự";
    else if (arr.length > 30) errors[key] = "Tối đa 30 dòng";
    else if (arr.length) policy[key] = arr;
  };
  list("amenities");
  list("furniture");
  list("rules");

  const text = (key: "deposit" | "occupancy" | "note", max: number) => {
    const v = (f[key] ?? "").trim();
    if (v.length > max) errors[key] = `Tối đa ${max} ký tự`;
    else if (v) policy[key] = v;
  };
  text("deposit", 500);
  text("occupancy", 200);
  text("note", 1000);

  const tiers: { term: string; pct: number }[] = [];
  for (const l of lines(f.commission)) {
    const i = l.lastIndexOf("|");
    const term = (i >= 0 ? l.slice(0, i) : "").trim();
    const pctText = (i >= 0 ? l.slice(i + 1) : l).replace(/%/g, "").trim();
    const pct = Number(pctText);
    if (!term || !/^\d{1,3}$/.test(pctText) || pct > 300) {
      errors.commission = `Dòng "${l}" cần dạng "Kỳ hạn | %" (vd: 12 tháng | 80)`;
      continue;
    }
    tiers.push({ term, pct });
  }
  if (tiers.length > 10) errors.commission = "Tối đa 10 bậc hoa hồng";
  if (tiers.length) policy.commissionTiers = tiers.slice(0, 10);

  return { policy, errors };
}

/** Chính sách → giá trị điền sẵn của form. */
export function policyToForm(p: SalesPolicy | null | undefined): PolicyForm {
  return {
    fees: (p?.fees ?? []).map((x) => `${x.label} | ${x.price}`).join("\n"),
    amenities: (p?.amenities ?? []).join("\n"),
    furniture: (p?.furniture ?? []).join("\n"),
    deposit: p?.deposit ?? "",
    occupancy: p?.occupancy ?? "",
    rules: (p?.rules ?? []).join("\n"),
    commission: (p?.commissionTiers ?? []).map((t) => `${t.term} | ${t.pct}`).join("\n"),
    note: p?.note ?? "",
  };
}

/** Chính sách rỗng? (để gợi ý từ cột cũ salesCommissionPct / salesNote). */
export function isPolicyEmpty(p: SalesPolicy | null | undefined) {
  if (!p) return true;
  return !(p.fees?.length || p.amenities?.length || p.furniture?.length || p.deposit || p.occupancy || p.rules?.length || p.commissionTiers?.length || p.note);
}

/** Gợi ý ban đầu từ cột cũ. */
export function policyFromLegacy(pct: number | null | undefined, note: string | null | undefined): SalesPolicy {
  const out: SalesPolicy = {};
  if (pct != null) out.commissionTiers = [{ term: "Tháng đầu", pct }];
  if (note?.trim()) out.note = note.trim();
  return out;
}

/** Phần chính sách được phép đưa cho KHÁCH (bỏ hoa hồng & ghi chú nội bộ) — danh sách trắng. */
export type PublicPolicy = Pick<SalesPolicy, "fees" | "amenities" | "furniture" | "deposit" | "occupancy" | "rules">;
export function toPublicPolicy(p: SalesPolicy | null | undefined): PublicPolicy | null {
  if (!p) return null;
  const out: PublicPolicy = {};
  if (p.fees?.length) out.fees = p.fees.map((f) => ({ label: String(f.label), price: String(f.price) }));
  if (p.amenities?.length) out.amenities = p.amenities.map(String);
  if (p.furniture?.length) out.furniture = p.furniture.map(String);
  if (p.deposit) out.deposit = String(p.deposit);
  if (p.occupancy) out.occupancy = String(p.occupancy);
  if (p.rules?.length) out.rules = p.rules.map(String);
  return Object.keys(out).length ? out : null;
}

/* ============================== Tin Zalo ============================== */

export type ZaloRoom = { code: string | null; roomType: string; price: number; availableFrom: string | null; areaM2?: number | null };

export type ZaloInput = {
  audience: "team" | "customer";
  title: string;
  area: string;
  addressFull?: string | null;
  rooms: ZaloRoom[];
  policy?: SalesPolicy | null;
  /** Hoa hồng dạng chữ khi không có bậc (vd nguồn ngoài "40–80% tháng đầu"). */
  commissionText?: string | null;
  /** Ghi chú chính sách thêm (nội bộ — vd chính sách đối tác). */
  extraNote?: string | null;
  serviceFeeNote?: string | null;
  contact?: string | null;
  shareUrl?: string | null;
  today: string;
};

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const roomTypeShort = (t: string) => ({ "1pn": "1PN", "2pn": "2PN", phong_tro: "Phòng trọ" } as Record<string, string>)[t] ?? ROOM_TYPES[t] ?? t;

/** Dòng phòng: "• P.502 · Studio · 5,3tr · trống ngay" */
export function zaloRoomLine(r: ZaloRoom, today: string) {
  const when = r.availableFrom && r.availableFrom > today ? `trống ${ddmm(r.availableFrom)}` : "trống ngay";
  const parts = [r.code ? `P.${r.code}` : null, roomTypeShort(r.roomType), r.areaM2 ? `${r.areaM2}m²` : null, formatVNDShort(r.price), when];
  return `• ${parts.filter(Boolean).join(" · ")}`;
}

/**
 * Sinh tin dán vào nhóm Zalo / gửi khách.
 *  - team: đủ địa chỉ, phí, cọc, quy định, HOA HỒNG, ghi chú, liên hệ quản lý.
 *  - customer: BỎ hoa hồng, ghi chú nội bộ, địa chỉ chi tiết & liên hệ quản lý; kèm link xem ảnh/đặt lịch.
 */
export function buildZaloText(i: ZaloInput): string {
  const team = i.audience === "team";
  const p = i.policy ?? {};
  const out: string[] = [];
  out.push(`🏢 ${i.title.toUpperCase()}${i.area ? ` — ${i.area}` : ""}`);
  if (team && i.addressFull) out.push(`📍 ${i.addressFull}`);
  const sorted = [...i.rooms].sort((a, b) => a.price - b.price || compareRoomCode(a.code ?? "", b.code ?? ""));
  out.push("");
  out.push(sorted.length ? `🔑 Phòng trống (${sorted.length}):` : "🔑 Hiện đã hết phòng trống");
  for (const r of sorted) out.push(zaloRoomLine(r, i.today));
  const fees = p.fees?.length ? p.fees.map((f) => `${f.label} ${f.price}`).join(" · ") : i.serviceFeeNote ?? null;
  if (fees || p.deposit || p.occupancy || p.furniture?.length || p.amenities?.length || p.rules?.length) out.push("");
  if (fees) out.push(`💡 Phí DV: ${fees}`);
  if (p.furniture?.length) out.push(`🛋️ Nội thất: ${p.furniture.join(", ")}`);
  if (p.amenities?.length) out.push(`✨ Tiện ích: ${p.amenities.join(", ")}`);
  if (p.deposit) out.push(`💰 Cọc: ${p.deposit}`);
  if (p.occupancy) out.push(`👥 ${p.occupancy}`);
  if (p.rules?.length) out.push(`⛔ ${p.rules.join(" · ")}`);
  if (team) {
    const tiers = p.commissionTiers?.length ? p.commissionTiers.map((t) => `HĐ ${t.term} ${t.pct}%`).join(" · ") : i.commissionText ?? null;
    if (tiers || p.note || i.extraNote || i.contact) out.push("");
    if (tiers) out.push(`🎁 Hoa hồng: ${tiers}`);
    if (p.note) out.push(`📝 ${p.note}`);
    if (i.extraNote) out.push(`📝 ${i.extraNote}`);
    if (i.contact) out.push(`📞 Dẫn khách: ${i.contact}`);
  } else {
    out.push("");
    out.push(i.shareUrl ? `👉 Xem ảnh & đặt lịch xem: ${i.shareUrl}` : "👉 Nhắn em để xem ảnh & hẹn lịch xem phòng nhé!");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/* ============================== Thông báo cập nhật ============================== */

export type BoardEvent = { kind: "lock" | "unlock" | "vacant" | "soon" | "reserved" | "rented"; code: string; at: Date };

const EVENT_TEXT: Record<BoardEvent["kind"], string> = {
  lock: "🔒 Lock", unlock: "🔓 Mở lock", vacant: "✅ Trống", soon: "⏳ Sắp trống", reserved: "📌 Đã cọc", rented: "🏠 Đã thuê",
};

/** "🔒 Lock P.104 — cập nhật phòng trống <tòa> @All" + danh sách phòng còn trống. */
export function buildUpdateNotice(input: { title: string; events: BoardEvent[]; vacantCodes: string[] }): string {
  // giữ sự kiện mới nhất cho mỗi phòng, theo thời gian
  const latest = new Map<string, BoardEvent>();
  for (const e of [...input.events].sort((a, b) => +a.at - +b.at)) latest.set(e.code, e);
  const evs = [...latest.values()].sort((a, b) => +a.at - +b.at);
  const head = evs.length ? evs.map((e) => `${EVENT_TEXT[e.kind]} P.${e.code}`).join(", ") : "📣 Cập nhật";
  const codes = [...input.vacantCodes].sort(compareRoomCode);
  const lines = [`${head} — cập nhật phòng trống ${input.title} @All`];
  lines.push(codes.length ? `Còn trống (${codes.length}): ${codes.map((c) => `P.${c}`).join(", ")}` : "Hiện đã kín phòng.");
  return lines.join("\n");
}

/** Trạng thái phòng → loại sự kiện (đổi trạng thái hôm nay). */
export function statusEvent(status: string): BoardEvent["kind"] | null {
  return ({ vacant: "vacant", notice: "soon", reserved: "reserved", occupied: "rented" } as Record<string, BoardEvent["kind"]>)[status] ?? null;
}

/** Lấy SĐT đầu tiên trong chuỗi liên hệ ("Chị Hạnh, 0900123001"). */
export function phoneIn(text: string | null | undefined): string | null {
  const m = (text ?? "").replace(/[.\s]/g, "").match(/(\+?84|0)\d{9,10}/);
  return m ? m[0].replace(/^\+?84/, "0") : null;
}
