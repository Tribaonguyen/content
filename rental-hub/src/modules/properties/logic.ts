/**
 * Logic thuần của module Tòa nhà & Phòng (không phụ thuộc server/CSDL) — dùng được ở client, server và test.
 */
import type { RoomStatus } from "@/db/schema/core";
import { ROOM_FEATURES, ROOM_STATUS } from "@/core/labels";

/** Danh sách trạng thái phòng (cùng thứ tự schema) — lấy từ labels để code client không kéo theo drizzle schema. */
export const ROOM_STATUS_LIST = Object.keys(ROOM_STATUS) as RoomStatus[];

/* ============================== Đếm trạng thái & lấp đầy ============================== */

export type StatusCounts = Record<RoomStatus, number> & { total: number };

export function emptyCounts(): StatusCounts {
  return { total: 0, vacant: 0, reserved: 0, occupied: 0, notice: 0, maintenance: 0 };
}

/** Đếm số phòng theo trạng thái từ danh sách phòng (đã loại phòng lưu trữ). */
export function countStatuses(rows: { status: RoomStatus }[]): StatusCounts {
  const c = emptyCounts();
  for (const r of rows) addStatus(c, r.status, 1);
  return c;
}

/** Cộng dồn n phòng có trạng thái `status` vào bộ đếm (dùng với kết quả GROUP BY). */
export function addStatus(c: StatusCounts, status: RoomStatus, n: number) {
  if (!ROOM_STATUS_LIST.includes(status)) return c;
  c[status] += n;
  c.total += n;
  return c;
}

export function sumCounts(list: StatusCounts[]): StatusCounts {
  const out = emptyCounts();
  for (const c of list) {
    out.total += c.total;
    for (const s of ROOM_STATUS_LIST) out[s] += c[s];
  }
  return out;
}

/**
 * Tỷ lệ lấp đầy = (đang ở + sắp trống) / tổng phòng không lưu trữ.
 * Phòng "sắp trống" vẫn đang có khách ở nên được tính là lấp đầy. Không có phòng → null.
 */
export function occupancyRate(c: Pick<StatusCounts, "total" | "occupied" | "notice">): number | null {
  if (!c.total) return null;
  return (c.occupied + c.notice) / c.total;
}

/** 0.8571 → "86%"; null → "—" */
export function formatPercent(rate: number | null): string {
  if (rate === null || Number.isNaN(rate)) return "—";
  return `${Math.round(rate * 100)}%`;
}

/* ============================== Sinh mã phòng hàng loạt ============================== */

export type BulkCodeOptions = {
  floorFrom: number;
  floorTo: number;
  /** Số phòng mỗi tầng */
  perFloor: number;
  /** Số thứ tự bắt đầu trong tầng (mặc định 1 → 101) */
  startNumber?: number;
  /** Tiền tố (vd khối "A" → A101) */
  prefix?: string;
};

export const BULK_MAX_ROOMS = 500;
export const BULK_MAX_FLOOR = 99;

/** Nhãn tầng trong mã phòng: tầng 0 (trệt) → "G", còn lại là số tầng. */
export function floorCodeLabel(floor: number): string {
  return floor === 0 ? "G" : String(floor);
}

/** Tên tầng hiển thị: 0 → "Tầng trệt", -1 → "Hầm 1", 5 → "Tầng 5". */
export function floorName(floor: number): string {
  if (floor === 0) return "Tầng trệt";
  if (floor < 0) return `Hầm ${-floor}`;
  return `Tầng ${floor}`;
}

/**
 * Sinh mã phòng theo mẫu {tiền tố}{tầng}{số 2 chữ số}: tầng 1, 5 phòng → 101..105; tầng 12 → 1201..; tầng trệt → G01..
 * Kết quả sắp theo tầng tăng dần rồi số phòng. Tham số không hợp lệ → mảng rỗng.
 */
export function generateRoomCodes(o: BulkCodeOptions): { code: string; floor: number }[] {
  const start = o.startNumber ?? 1;
  const prefix = normalizeCode(o.prefix ?? "");
  const ints = [o.floorFrom, o.floorTo, o.perFloor, start];
  if (!ints.every(Number.isInteger)) return [];
  if (o.floorFrom < 0 || o.floorTo > BULK_MAX_FLOOR || o.floorFrom > o.floorTo) return [];
  if (o.perFloor < 1 || start < 1 || start + o.perFloor - 1 > 99) return [];
  if ((o.floorTo - o.floorFrom + 1) * o.perFloor > BULK_MAX_ROOMS) return [];
  const out: { code: string; floor: number }[] = [];
  for (let f = o.floorFrom; f <= o.floorTo; f++) {
    for (let i = 0; i < o.perFloor; i++) {
      out.push({ code: `${prefix}${floorCodeLabel(f)}${String(start + i).padStart(2, "0")}`, floor: f });
    }
  }
  return out;
}

/** Tách danh sách mã định tạo thành: cần tạo / bỏ qua vì đã tồn tại (so sánh không phân biệt hoa thường). */
export function splitExistingCodes<T extends { code: string }>(planned: T[], existingCodes: Iterable<string>) {
  const existing = new Set([...existingCodes].map((c) => normalizeCode(c)));
  const toCreate: T[] = [];
  const skipped: T[] = [];
  const seen = new Set<string>();
  for (const p of planned) {
    const key = normalizeCode(p.code);
    if (existing.has(key) || seen.has(key)) skipped.push(p);
    else {
      seen.add(key);
      toCreate.push(p);
    }
  }
  return { toCreate, skipped };
}

/* ============================== Mã, chuỗi, tìm kiếm ============================== */

/** Chuẩn hóa mã (tòa/phòng): bỏ khoảng trắng, viết hoa. */
export function normalizeCode(s: string): string {
  return s.replace(/\s+/g, "").toUpperCase();
}

/** Bỏ dấu tiếng Việt + chữ thường để tìm kiếm: "Gò Vấp" → "go vap". */
export function normalizeText(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Tên chủ tài khoản ngân hàng: viết hoa không dấu (chuẩn VietQR). */
export function toBankAccountName(s: string): string {
  return normalizeText(s).toUpperCase();
}

/** Mọi từ khóa trong q đều phải xuất hiện trong ít nhất một trường (không phân biệt dấu). */
export function matchesSearch(fields: (string | null | undefined)[], q: string | null | undefined): boolean {
  const terms = normalizeText(q).split(" ").filter(Boolean);
  if (!terms.length) return true;
  const hay = fields.map(normalizeText).join(" | ");
  return terms.every((t) => hay.includes(t));
}

/** So sánh mã phòng tự nhiên: "2" < "10", "101" < "102" < "G01". */
export function compareRoomCode(a: string, b: string): number {
  return a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
}

/** Nhóm phòng theo tầng — tầng cao ở trên, trong tầng sắp theo mã. */
export function groupRoomsByFloor<T extends { floor: number; code: string }>(rooms: T[]): { floor: number; rooms: T[] }[] {
  const map = new Map<number, T[]>();
  for (const r of rooms) {
    const list = map.get(r.floor);
    if (list) list.push(r);
    else map.set(r.floor, [r]);
  }
  return [...map.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([floor, list]) => ({ floor, rooms: [...list].sort((x, y) => compareRoomCode(x.code, y.code)) }));
}

/* ============================== Loại phòng & đặc điểm ============================== */

/** Viết tắt loại phòng cho ô sơ đồ. */
export const ROOM_TYPE_SHORT: Record<string, string> = {
  studio: "Studio",
  "1pn": "1PN",
  "2pn": "2PN",
  duplex: "Duplex",
  gac_lung: "Gác",
  phong_tro: "Trọ",
  sleepbox: "KTX",
  mat_bang: "MB",
  nguyen_can: "NC",
};

export function roomTypeShort(t: string): string {
  return ROOM_TYPE_SHORT[t] ?? t;
}

export type FeatureKey = keyof typeof ROOM_FEATURES;
export const FEATURE_KEYS = Object.keys(ROOM_FEATURES) as FeatureKey[];

/** Tên ô nhập của đặc điểm trong form. */
export const featureField = (k: FeatureKey) => `feature_${k}`;

/** Đọc đặc điểm từ dữ liệu form (feature_<key>) — chỉ giữ khóa/giá trị hợp lệ theo ROOM_FEATURES. */
export function pickFeatures(raw: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of FEATURE_KEYS) {
    const v = raw[featureField(k)];
    if (v && Object.prototype.hasOwnProperty.call(ROOM_FEATURES[k].options, v)) out[k] = v;
  }
  return out;
}

/**
 * Gộp đặc điểm mới vào jsonb cũ: các khóa thuộc ROOM_FEATURES lấy theo form (bỏ trống = xóa),
 * khóa lạ (module khác ghi) được giữ nguyên.
 */
export function mergeFeatures(
  current: Record<string, string | boolean | number | null>,
  next: Record<string, string>,
): Record<string, string | boolean | number | null> {
  const out: Record<string, string | boolean | number | null> = {};
  for (const [k, v] of Object.entries(current ?? {})) {
    if (!(FEATURE_KEYS as string[]).includes(k)) out[k] = v;
  }
  return { ...out, ...next };
}

/** Danh sách đặc điểm để hiển thị chip: [{ label: "Cửa sổ", value: "Cửa sổ trời" }]. */
export function describeFeatures(features: Record<string, unknown> | null | undefined): { key: string; label: string; value: string }[] {
  const out: { key: string; label: string; value: string }[] = [];
  for (const k of FEATURE_KEYS) {
    const v = features?.[k];
    if (v === undefined || v === null || v === "") continue;
    const options = ROOM_FEATURES[k].options as Record<string, string>;
    out.push({ key: k, label: ROOM_FEATURES[k].label, value: options[String(v)] ?? String(v) });
  }
  return out;
}

/* ============================== Đổi trạng thái thủ công ============================== */

export type ManualStatus = "maintenance" | "vacant";

/**
 * Quy tắc đổi trạng thái THỦ CÔNG (các trạng thái khác do module Hợp đồng điều khiển):
 *  - Chỉ khi phòng KHÔNG có hợp đồng đang hiệu lực.
 *  - → maintenance (khóa bảo trì) từ trạng thái khác maintenance.
 *  - → vacant chỉ từ maintenance (mở khóa bảo trì).
 */
export function checkManualStatusChange(
  current: RoomStatus,
  target: ManualStatus,
  hasActiveContract: boolean,
): { ok: true } | { ok: false; reason: string } {
  if (hasActiveContract) {
    return { ok: false, reason: "Phòng đang có hợp đồng hiệu lực — không thể đổi trạng thái thủ công. Hãy xử lý hợp đồng trước." };
  }
  if (target === "maintenance") {
    if (current === "maintenance") return { ok: false, reason: "Phòng đã ở trạng thái bảo trì." };
    return { ok: true };
  }
  if (current !== "maintenance") return { ok: false, reason: "Chỉ mở khóa về Trống khi phòng đang Bảo trì." };
  return { ok: true };
}

/* ============================== Tiện ích khác ============================== */

/** "Phường 7, Gò Vấp" — khu vực theo địa giới cũ (khách vẫn quen tìm theo tên cũ). */
export function oldAreaText(b: { wardOld: string | null; districtOld: string | null }): string | null {
  const parts = [b.wardOld, b.districtOld].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Id trên URL có đúng dạng UUID không (tránh lỗi CSDL với id rác → trả 404). */
export const isUuid = (s: string | null | undefined): s is string => !!s && UUID_RE.test(s);

/** "2026-12-01" → "01/12" (ngắn gọn cho ô sơ đồ). */
export function shortDate(iso: string | null | undefined): string {
  const m = iso?.match(/^\d{4}-(\d{2})-(\d{2})/);
  return m ? `${m[2]}/${m[1]}` : "";
}
