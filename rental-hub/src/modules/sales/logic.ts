/**
 * MODULE SALE PHÒNG — logic thuần (không CSDL, không server). Dùng được ở server, client component và test.
 */
import { diffDays, formatVNDShort, parseMoney, todayISO } from "@/core/format";
import { ROOM_FEATURES } from "@/core/labels";
import type { InventoryFilter } from "@/core/inventory-logic";
import { maskPhone } from "@/modules/customers/logic";

/* ============================== Hằng số nghiệp vụ ============================== */

/** Luật giữ khách: sale giữ khách trong 14 ngày kể từ lần tương tác cuối. */
export const RETENTION_DAYS = 14;
/** Giữ chỗ: mặc định 2 giờ, tối đa 24 giờ. */
export const HOLD_DEFAULT_HOURS = 2;
export const HOLD_MAX_HOURS = 24;
/** Bộ sưu tập gửi khách. */
export const SHARE_MAX_ITEMS = 10;
export const SHARE_TTL_DAYS = 14;
/** Chống spam đặt lịch qua link công khai: tối đa 5 yêu cầu / bộ sưu tập / giờ. */
export const SHARE_BOOKING_LIMIT_PER_HOUR = 5;
/** Lọc cứng ngân sách: giá ≤ ngân sách tối đa × 1,1. */
export const BUDGET_TOLERANCE = 1.1;
/** Phần sale được hưởng mặc định (% hoa hồng). */
export const DEFAULT_SALES_SHARE_PCT = 60;

export const PIPELINE_STAGES = ["new", "contacted", "viewing", "negotiating", "won", "lost"] as const;
export type Stage = (typeof PIPELINE_STAGES)[number];
/** Giai đoạn "đang chăm sóc" (chưa có kết quả). */
export const OPEN_STAGES: Stage[] = ["new", "contacted", "viewing", "negotiating"];

export const ACTIVITY_TYPES: Record<string, string> = {
  note: "Ghi chú", call: "Gọi điện", zalo: "Nhắn Zalo", share: "Gửi phòng", viewing: "Lịch xem",
  stage: "Đổi giai đoạn", hold: "Giữ chỗ", deal: "Chốt phòng", system: "Hệ thống",
};

export const DEPOSIT_HOLDERS = ["Công ty", "Đối tác", "Sale", "Chủ nhà"] as const;

export const isStage = (s: unknown): s is Stage => typeof s === "string" && (PIPELINE_STAGES as readonly string[]).includes(s);

/* ============================== Số điện thoại ============================== */

/**
 * Chuẩn hóa SĐT để so trùng: bỏ mọi ký tự không phải số, "+84"/"0084"/"84…" → "0…".
 * "+84 900.456-001" → "0900456001"; "900456001" → "0900456001". Không có chữ số → "".
 */
export function normalizePhone(input: string | null | undefined): string {
  if (!input) return "";
  const raw = String(input).trim();
  let d = raw.replace(/\D/g, "");
  if (!d) return "";
  if (raw.startsWith("+84") || d.startsWith("0084")) d = "0" + d.replace(/^(00)?84/, "");
  else if (d.startsWith("84") && d.length === 11) d = "0" + d.slice(2);
  else if (!d.startsWith("0") && d.length === 9) d = "0" + d;
  return d;
}

/** SĐT Việt Nam hợp lệ sau chuẩn hóa: bắt đầu bằng 0, tổng 9–11 chữ số. */
export function isValidPhone(p: string): boolean {
  return /^0\d{8,10}$/.test(p);
}

/** Hiện SĐT đầy đủ khi được phép, ngược lại che "0900•••001". */
export function displayPhone(phone: string | null | undefined, visible: boolean): string | null {
  if (!phone) return null;
  return visible ? phone : maskPhone(phone);
}

/* ============================== Luật giữ khách & quyền xem lead ============================== */

export type LeadOwnership = {
  id: string;
  ownerId: string | null;
  ownerName?: string | null;
  stage: string;
  archivedAt: Date | null;
  lastActivityAt: Date;
};

/** Lead đang hoạt động: chưa lưu trữ và chưa thất bại. */
export function isActiveLead(l: Pick<LeadOwnership, "archivedAt" | "stage">): boolean {
  return !l.archivedAt && l.stage !== "lost";
}

/** Hạn giữ khách = lần tương tác cuối + 14 ngày. */
export function retentionUntil(lastActivityAt: Date): Date {
  return new Date(lastActivityAt.getTime() + RETENTION_DAYS * 86_400_000);
}

/** Lead đang được sale chủ quản bảo vệ (còn trong 14 ngày tương tác). */
export function isProtected(l: Pick<LeadOwnership, "ownerId" | "lastActivityAt">, now: Date): boolean {
  return !!l.ownerId && retentionUntil(l.lastActivityAt).getTime() > now.getTime();
}

export type RetentionDecision =
  | { kind: "create" }
  | { kind: "mine"; leadId: string }
  | { kind: "claim_pool"; leadId: string }
  | { kind: "reclaim"; leadId: string; previousOwnerId: string; previousOwnerName: string | null }
  | { kind: "blocked"; leadId: string; ownerId: string; ownerName: string | null; until: Date };

/**
 * Quyết định khi sale `userId` tạo khách có SĐT trùng các lead `existing` (cùng SĐT chuẩn hóa).
 *  - Lead lưu trữ / thất bại: bỏ qua (tạo mới).
 *  - Đã có lead của chính mình → "mine" (mở lead đó, không tạo trùng).
 *  - Lead của sale khác còn trong 14 ngày tương tác → "blocked" ("Khách đã thuộc X đến ngày Y").
 *  - Lead không chủ (pool) → "claim_pool" (ai có lead.manage cũng nhận được).
 *  - Lead của sale khác quá 14 ngày không tương tác → "reclaim" (chuyển chủ sang người tạo).
 */
export function decideRetention(existing: LeadOwnership[], userId: string, now: Date): RetentionDecision {
  const active = existing.filter(isActiveLead).sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
  if (!active.length) return { kind: "create" };
  const mine = active.find((l) => l.ownerId === userId);
  if (mine) return { kind: "mine", leadId: mine.id };
  const guarded = active.find((l) => l.ownerId && isProtected(l, now));
  if (guarded) {
    return { kind: "blocked", leadId: guarded.id, ownerId: guarded.ownerId!, ownerName: guarded.ownerName ?? null, until: retentionUntil(guarded.lastActivityAt) };
  }
  const pool = active.find((l) => !l.ownerId);
  if (pool) return { kind: "claim_pool", leadId: pool.id };
  const stale = active[0];
  return { kind: "reclaim", leadId: stale.id, previousOwnerId: stale.ownerId!, previousOwnerName: stale.ownerName ?? null };
}

export type Viewer = { id: string; viewAll: boolean };

/** Sale chỉ thấy/sửa lead của mình + lead không chủ (pool); lead.view_all thấy tất cả. */
export function canSeeLead(v: Viewer, lead: { ownerId: string | null }): boolean {
  return v.viewAll || !lead.ownerId || lead.ownerId === v.id;
}

/** SĐT lead hiện đầy đủ cho chủ lead & lead.view_all; người khác (vd xem lead pool) bị che. */
export function canSeeLeadPhone(v: Viewer, lead: { ownerId: string | null }): boolean {
  return v.viewAll || (!!lead.ownerId && lead.ownerId === v.id);
}

/* ============================== Giai đoạn ============================== */

const STAGE_RANK: Record<Stage, number> = { new: 0, contacted: 1, viewing: 2, negotiating: 3, won: 4, lost: -1 };

/** Chỉ tiến (không lùi) giai đoạn; lead đã chốt/thất bại giữ nguyên. */
export function advanceStage(current: string, target: Stage): Stage {
  const cur = isStage(current) ? current : "new";
  if (cur === "won" || cur === "lost") return cur;
  return STAGE_RANK[target] > STAGE_RANK[cur] ? target : cur;
}

/** Giai đoạn lead sau khi ghi kết quả xem phòng. */
export function stageAfterViewing(current: string, status: string, outcome: string | null | undefined): Stage {
  const cur = isStage(current) ? current : "new";
  if (status === "done") {
    if (outcome === "interested" || outcome === "deposited") return advanceStage(cur, "negotiating");
    return advanceStage(cur, "viewing");
  }
  return cur;
}

/* ============================== Giữ chỗ ============================== */

/** Số giờ giữ chỗ hợp lệ: mặc định 2, kẹp trong [1, 24]. */
export function clampHoldHours(h: number | null | undefined): number {
  if (h === null || h === undefined || !Number.isFinite(h)) return HOLD_DEFAULT_HOURS;
  return Math.min(HOLD_MAX_HOURS, Math.max(1, Math.round(h)));
}

/** Giữ chỗ còn hiệu lực: chưa nhả và chưa hết giờ (không cần cron). */
export function isHoldActive(h: { releasedAt: Date | null; expiresAt: Date }, now: Date): boolean {
  return !h.releasedAt && h.expiresAt.getTime() > now.getTime();
}

/** Khóa advisory cho 1 mặt hàng (chống 2 sale giữ/chốt cùng lúc). */
export const itemLockKey = (kind: "room" | "listing", id: string) => `sales:item:${kind}:${id}`;

/* ============================== Hoa hồng ============================== */

/** Hoa hồng = tiền phòng × % (của 1 tháng tiền phòng), làm tròn VND. */
export function computeCommission(rent: number, pct: number | null | undefined): number {
  if (!pct || pct <= 0 || rent <= 0) return 0;
  return Math.round((rent * pct) / 100);
}

export function computeSalesShare(commission: number, sharePct: number | null | undefined): number {
  if (!sharePct || sharePct <= 0 || commission <= 0) return 0;
  return Math.round((commission * Math.min(100, sharePct)) / 100);
}

/** Trạng thái hoa hồng suy ra từ số đã nhận. */
export function deriveCommissionStatus(expected: number, received: number, dealStatus?: string): "pending" | "partial" | "received" | "cancelled" {
  if (dealStatus === "cancelled") return "cancelled";
  if (received <= 0) return "pending";
  if (received >= expected) return "received";
  return "partial";
}

/* ============================== Ngày giờ ============================== */

/** "2026-11-30T14:00" (giờ VN từ ô datetime-local) → Date. Sai định dạng → null. */
export function parseLocalDateTime(v: string | null | undefined): Date | null {
  if (!v) return null;
  const m = String(v).trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}:${m[3]}:00+07:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Date → "2026-11-30T14:00" theo giờ VN (giá trị mặc định cho ô datetime-local). */
export function toLocalDateTimeInput(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

/** Giờ hẹn xem mặc định: tròn giờ, sau hiện tại ~2 tiếng (giá trị ô datetime-local). */
export function defaultViewingInput(now: Date): string {
  const t = Math.ceil(now.getTime() / 3_600_000) * 3_600_000 + 2 * 3_600_000;
  return toLocalDateTimeInput(new Date(t));
}

/** Date → "14:05" giờ VN. */
export function formatTime(d: Date): string {
  return new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

const WEEKDAYS = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

/** Nhãn ngày cho lịch xem: "Hôm nay", "Ngày mai", "Hôm qua", "Thứ 4, 02/12". */
export function dayLabel(iso: string, today: string): string {
  const diff = diffDays(today, iso);
  if (diff === 0) return "Hôm nay";
  if (diff === 1) return "Ngày mai";
  if (diff === -1) return "Hôm qua";
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return `${WEEKDAYS[dow]}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** Nhóm danh sách theo ngày (giờ VN), giữ thứ tự đầu vào. */
export function groupByDay<T>(items: T[], dateOf: (t: T) => Date): { day: string; items: T[] }[] {
  const out: { day: string; items: T[] }[] = [];
  for (const it of items) {
    const day = todayISO(dateOf(it));
    const last = out[out.length - 1];
    if (last && last.day === day) last.items.push(it);
    else out.push({ day, items: [it] });
  }
  return out;
}

/** Thứ 2 đầu tuần (ISO) của ngày `today`. */
export function startOfWeek(today: string): string {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const back = (dow + 6) % 7;
  const t = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10)) - back * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/* ============================== Tiêu chí (đặc điểm) ============================== */

/** Chip tiêu chí: key trong rooms.features + giá trị yêu cầu. */
export const FEATURE_CHIPS = [
  { id: "window", key: "window", value: "troi", label: "Cửa sổ" },
  { id: "balcony", key: "balcony", value: "co", label: "Ban công" },
  { id: "furniture", key: "furniture", value: "full", label: "Full nội thất" },
  { id: "pet", key: "pet", value: "co", label: "Thú cưng" },
  { id: "ev", key: "ev", value: "co", label: "Xe điện" },
  { id: "foreigner", key: "foreigner", value: "co", label: "Nước ngoài" },
  { id: "washer", key: "washer", value: "rieng", label: "Máy giặt riêng" },
  { id: "kitchen", key: "kitchen", value: "rieng", label: "Bếp riêng" },
  { id: "freeHours", key: "freeHours", value: "tu_do", label: "Giờ tự do" },
] as const;

/** Quận (tên cũ) hay gặp ở TP.HCM — chip chọn nhanh khi nhập khách. */
export const HCM_DISTRICTS = [
  "Bình Thạnh", "Phú Nhuận", "Gò Vấp", "Tân Bình", "Quận 1", "Quận 3", "Quận 10", "Quận 7", "Thủ Đức",
  "Tân Phú", "Quận 4", "Quận 5", "Quận 12", "Bình Tân", "Bình Chánh",
] as const;

/** 6 chip lọc bắt buộc ở kho phòng. */
export const INVENTORY_CHIP_IDS = ["window", "pet", "ev", "foreigner", "furniture", "balcony"] as const;

/** ["window","pet"] → { window: "troi", pet: "co" } (bỏ id lạ). */
export function chipsToNeeds(ids: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of ids) {
    const c = FEATURE_CHIPS.find((x) => x.id === id);
    if (c) out[c.key] = c.value;
  }
  return out;
}

/** { window: "troi" } → ["window"] (chỉ những cặp khớp chip). */
export function needsToChips(needs: Record<string, string> | undefined | null): string[] {
  if (!needs) return [];
  return FEATURE_CHIPS.filter((c) => needs[c.key] === c.value).map((c) => c.id);
}

/** Nhãn ngắn cho 1 tiêu chí { key: value }: "Cửa sổ trời", "Thú cưng: Cho phép". */
export function featureLabel(key: string, value: string): string {
  const chip = FEATURE_CHIPS.find((c) => c.key === key && c.value === value);
  if (chip) return chip.label;
  const def = (ROOM_FEATURES as Record<string, { label: string; options: Record<string, string> }>)[key];
  if (!def) return `${key}: ${value}`;
  return `${def.label}: ${def.options[value] ?? value}`;
}

/** Mô tả đặc điểm phòng (chỉ key đã biết) — dùng cho thẻ phòng. */
export function describeFeatures(features: Record<string, unknown> | null | undefined): string[] {
  if (!features) return [];
  const out: string[] = [];
  const defs = ROOM_FEATURES as Record<string, { label: string; options: Record<string, string> }>;
  for (const [k, def] of Object.entries(defs)) {
    const v = features[k];
    if (v === null || v === undefined || v === "") continue;
    const label = def.options[String(v)];
    if (!label) continue;
    if (String(v) === "khong") continue; // bỏ "Không ..." cho gọn
    out.push(k === "window" || k === "furniture" || k === "kitchen" ? label : `${def.label}: ${label}`);
  }
  return out;
}

/* ============================== Bộ lọc kho phòng trên URL ============================== */

export type SearchParamsLike = Record<string, string | string[] | undefined>;

export const all = (v: string | string[] | undefined): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).flatMap((x) => x.split(",")).map((x) => x.trim()).filter(Boolean);
export const one = (v: string | string[] | undefined): string | undefined => {
  const x = Array.isArray(v) ? v[0] : v;
  return x && x.trim() ? x.trim() : undefined;
};

export type InventoryParams = {
  q?: string; source: "all" | "internal" | "external"; d: string[]; z: string[]; t: string[];
  pmin?: string; pmax?: string; amin?: string; f: string[]; by?: string; hh: boolean;
  sort: NonNullable<InventoryFilter["sort"]>; leadId?: string;
};

const SORTS = ["price_asc", "price_desc", "newest", "available"] as const;

/** Đọc tham số URL của /sales/inventory. */
export function parseInventoryParams(sp: SearchParamsLike): InventoryParams {
  const source = one(sp.source);
  const sort = one(sp.sort);
  const by = one(sp.by);
  return {
    q: one(sp.q),
    source: source === "internal" || source === "external" ? source : "all",
    d: all(sp.d), z: all(sp.z), t: all(sp.t),
    pmin: one(sp.pmin), pmax: one(sp.pmax), amin: one(sp.amin),
    f: all(sp.f).filter((x) => (INVENTORY_CHIP_IDS as readonly string[]).includes(x)),
    by: by && /^\d{4}-\d{2}-\d{2}$/.test(by) ? by : undefined,
    hh: one(sp.hh) === "1",
    sort: (SORTS as readonly string[]).includes(sort ?? "") ? (sort as InventoryParams["sort"]) : "price_asc",
    leadId: one(sp.leadId),
  };
}

/** Tham số URL → bộ lọc của searchInventory. Giá nhập kiểu "4tr5" qua parseMoney. */
export function toInventoryFilter(p: InventoryParams): InventoryFilter {
  const priceMin = p.pmin ? parseMoney(p.pmin) : null;
  const priceMax = p.pmax ? parseMoney(p.pmax) : null;
  const areaMin = p.amin ? Number(p.amin.replace(",", ".")) : NaN;
  return {
    q: p.q,
    source: p.source,
    districts: p.d.length ? p.d : undefined,
    zones: p.z.length ? p.z : undefined,
    roomTypes: p.t.length ? p.t : undefined,
    priceMin: priceMin ?? undefined,
    priceMax: priceMax ?? undefined,
    areaMin: Number.isFinite(areaMin) && areaMin > 0 ? areaMin : undefined,
    features: p.f.length ? chipsToNeeds(p.f) : undefined,
    availableBy: p.by,
    hideHeld: p.hh || undefined,
    sort: p.sort,
  };
}

/** Dựng query string (bỏ giá trị rỗng). */
export function buildQuery(params: Record<string, string | string[] | number | boolean | null | undefined>): string {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === false || v === "") continue;
    if (Array.isArray(v)) for (const x of v) { if (x) usp.append(k, x); }
    else usp.set(k, v === true ? "1" : String(v));
  }
  const s = usp.toString();
  return s ? `?${s}` : "";
}

/* ============================== Lý do khớp/lệch ============================== */

/** "Vượt ngân sách 300k" / "Rẻ hơn 1,2tr". */
export const moneyDelta = (n: number) => formatVNDShort(Math.abs(Math.round(n)));

/* ============================== Mẫu tin nhắn Zalo ============================== */

export function shareMessage(input: {
  customerName?: string | null; title: string; url: string; count: number; message?: string | null;
  salesName: string; salesPhone?: string | null; expiresAt: Date;
}): string {
  const hi = input.customerName ? `Chào anh/chị ${input.customerName.trim().split(/\s+/).slice(-1)[0]},` : "Chào anh/chị,";
  const lines = [
    hi,
    input.message?.trim() || `Em gửi ${input.count} phòng phù hợp với nhu cầu của mình ạ.`,
    `👉 ${input.title}: ${input.url}`,
    "Anh/chị xem ảnh, giá và bấm \"Đặt lịch xem\" ngay trên link giúp em nhé.",
    `Link có hiệu lực đến ${new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit" }).format(input.expiresAt)}.`,
    `— ${input.salesName}${input.salesPhone ? ` · ${input.salesPhone}` : ""}`,
  ];
  return lines.join("\n");
}

/** Link Zalo mở chat theo SĐT. */
export function zaloLink(phone: string | null | undefined): string | null {
  const p = normalizePhone(phone);
  return p ? `https://zalo.me/${p}` : null;
}

/* ============================== Thống kê phản hồi ============================== */

/** Đếm lý do từ chối (giảm dần). */
export function countRejectReasons(rows: { rejectReasons: string[] | null }[]): { reason: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) for (const x of r.rejectReasons ?? []) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}

/** Tham chiếu mặt hàng "room:<uuid>" | "listing:<uuid>" → { kind, id }. */
export function parseItemRef(ref: string): { kind: "room" | "listing"; id: string } | null {
  const m = String(ref).match(/^(room|listing):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  return m ? { kind: m[1] as "room" | "listing", id: m[2].toLowerCase() } : null;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID_RE.test(s);

/** Token link công khai: base64url ≥ 32 ký tự (24 byte). */
export const isShareToken = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(s);

/* Bảng hàng (sơ đồ phòng, tin Zalo, chính sách) — xem board-logic.ts */
export * from "./board-logic";
