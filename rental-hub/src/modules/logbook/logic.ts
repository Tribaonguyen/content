/**
 * MODULE NHẬT KÝ — logic thuần (không phụ thuộc server/CSDL), dùng được ở client, server và test.
 */
import type { LogCategory, LogSeverity, LogStatus } from "@/db/schema/logbook";
import { diffDays, currentPeriod, shiftPeriod, todayISO, formatDate } from "@/core/format";

/** Loại nhật ký người dùng được tự ghi (thứ tự hiển thị trên form). */
export const MANUAL_CATEGORIES = [
  "incident", "maintenance", "inspection", "safety", "cleaning", "note",
] as const satisfies readonly LogCategory[];
export type ManualCategory = (typeof MANUAL_CATEGORIES)[number];

/** Loại do hệ thống tự ghi (logActivity) — KHÔNG cho chọn trên form. */
export const SYSTEM_CATEGORIES = ["move_in", "move_out", "payment", "system"] as const satisfies readonly LogCategory[];

/** Tất cả loại (thứ tự chip lọc). */
export const ALL_CATEGORIES = [...MANUAL_CATEGORIES, ...SYSTEM_CATEGORIES] as const;

/** Loại cần theo dõi xử lý (có trạng thái). */
export const TRACKED_CATEGORIES = ["incident", "maintenance"] as const satisfies readonly LogCategory[];

export const SEVERITIES = ["low", "normal", "high", "critical"] as const satisfies readonly LogSeverity[];
/** Mức độ từ nặng → nhẹ (hiển thị bộ đếm). */
export const SEVERITIES_DESC = ["critical", "high", "normal", "low"] as const satisfies readonly LogSeverity[];
export const STATUSES = ["open", "in_progress", "resolved"] as const satisfies readonly LogStatus[];
/** Trạng thái "chưa xong" = chưa xử lý + đang xử lý. */
export const UNRESOLVED_STATUSES = ["open", "in_progress"] as const satisfies readonly LogStatus[];

/** refType của các mốc xử lý (bắt đầu/hoàn tất/mở lại/thêm ảnh) — ghi thành dòng con, ẩn khỏi dòng thời gian. */
export const WORKFLOW_REF_TYPE = "logbook_entry";
/** entityType của ảnh nhật ký trong bảng attachments. */
export const ATTACHMENT_ENTITY = "logbook_entry";

export const PAGE_SIZE = 50;
export const MAX_PAGES = 40;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
export const UUID_PATTERN = UUID_RE;

export const isManualCategory = (c: string): c is ManualCategory => (MANUAL_CATEGORIES as readonly string[]).includes(c);
export const isTrackedCategory = (c: string) => (TRACKED_CATEGORIES as readonly string[]).includes(c);
export const isSeverity = (v: string): v is LogSeverity => (SEVERITIES as readonly string[]).includes(v);
export const isStatus = (v: string): v is LogStatus => (STATUSES as readonly string[]).includes(v);
const isCategory = (v: string): v is LogCategory => (ALL_CATEGORIES as readonly string[]).includes(v);

/** Trạng thái ban đầu khi tạo: sự cố/bảo trì mặc định "open"; loại khác không theo dõi (null). */
export function initialStatus(category: string, requested?: LogStatus | null): LogStatus | null {
  if (!isTrackedCategory(category)) return null;
  return requested ?? "open";
}

export type WorkflowAction = "start" | "resolve" | "reopen";

/** Kiểm tra chuyển trạng thái hợp lệ. */
export function canTransition(status: LogStatus | null, action: WorkflowAction): boolean {
  if (!status) return false;
  if (action === "start") return status === "open";
  if (action === "resolve") return status === "open" || status === "in_progress";
  return status === "resolved";
}

// ===================== Bộ lọc danh sách =====================

export type StatusFilter = LogStatus | "unresolved";
export const STATUS_FILTERS: { value: StatusFilter | undefined; label: string }[] = [
  { value: undefined, label: "Tất cả" },
  { value: "unresolved", label: "Cần xử lý" },
  { value: "open", label: "Chưa xử lý" },
  { value: "in_progress", label: "Đang xử lý" },
  { value: "resolved", label: "Đã xử lý" },
];

export type LogFilters = {
  buildingId?: string;
  roomId?: string;
  category?: LogCategory;
  status?: StatusFilter;
  severity?: LogSeverity;
  q?: string;
  hideSystem: boolean;
  page: number;
};

type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

/**
 * Đọc bộ lọc từ URL. Giá trị enum lạ bị bỏ qua; id sai định dạng → invalidId (trang trả 404).
 */
export function parseLogFilters(sp: SearchParams): { filters: LogFilters; invalidId: boolean } {
  const buildingId = first(sp.buildingId);
  const roomId = first(sp.roomId);
  const category = first(sp.category);
  const status = first(sp.status);
  const severity = first(sp.severity);
  const q = first(sp.q)?.slice(0, 100);
  const system = first(sp.system);
  const pageNum = Number(first(sp.page) ?? "1");
  const invalidId = (!!buildingId && !isUuid(buildingId)) || (!!roomId && !isUuid(roomId));
  return {
    invalidId,
    filters: {
      buildingId: buildingId && isUuid(buildingId) ? buildingId : undefined,
      roomId: roomId && isUuid(roomId) ? roomId : undefined,
      category: category && isCategory(category) ? category : undefined,
      status: status === "unresolved" || (status && isStatus(status)) ? (status as StatusFilter) : undefined,
      severity: severity && isSeverity(severity) ? severity : undefined,
      q: q || undefined,
      hideSystem: system === "0" || system === "hide",
      page: Number.isInteger(pageNum) && pageNum > 1 ? Math.min(pageNum, MAX_PAGES) : 1,
    },
  };
}

/** Dựng URL /logbook với bộ lọc hiện tại + thay đổi. Đổi bộ lọc thì quay về trang 1 (trừ khi patch có page). */
export function logbookHref(f: LogFilters, patch: Partial<LogFilters> = {}): string {
  const m: LogFilters = { ...f, page: 1, ...patch };
  const p = new URLSearchParams();
  if (m.buildingId) p.set("buildingId", m.buildingId);
  if (m.roomId) p.set("roomId", m.roomId);
  if (m.category) p.set("category", m.category);
  if (m.status) p.set("status", m.status);
  if (m.severity) p.set("severity", m.severity);
  if (m.q) p.set("q", m.q);
  if (m.hideSystem) p.set("system", "0");
  if (m.page > 1) p.set("page", String(m.page));
  const s = p.toString();
  return s ? `/logbook?${s}` : "/logbook";
}

/** Có bộ lọc nào đang bật (ngoài phân trang) không. */
export const hasActiveFilters = (f: LogFilters) =>
  !!(f.buildingId || f.roomId || f.category || f.status || f.severity || f.q || f.hideSystem);

/** Escape ký tự đặc biệt của LIKE/ILIKE. */
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// ===================== Thời gian (giờ VN) =====================

const VN_OFFSET_MS = 7 * 3600 * 1000; // Việt Nam không có giờ mùa hè: luôn UTC+7
const WEEKDAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

/** Khóa ngày theo giờ VN: YYYY-MM-DD. */
export const dayKeyVN = (d: Date) => todayISO(d);

/** Nhóm danh sách (đã sắp xếp) theo ngày giờ VN, giữ nguyên thứ tự. */
export function groupByDay<T extends { occurredAt: Date }>(items: T[]): { day: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const it of items) {
    const k = dayKeyVN(it.occurredAt);
    const arr = groups.get(k);
    if (arr) arr.push(it);
    else groups.set(k, [it]);
  }
  return [...groups.entries()].map(([day, list]) => ({ day, items: list }));
}

/** "2026-11-28" → "Thứ Bảy" */
export function weekdayVN(day: string): string {
  const t = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
  return WEEKDAYS[new Date(t).getUTCDay()];
}

/** Tiêu đề nhóm ngày: "Hôm nay", "Hôm qua" hoặc thứ trong tuần + ngày. */
export function dayLabel(day: string, today: string): { title: string; date: string } {
  const delta = diffDays(day, today);
  const title = delta === 0 ? "Hôm nay" : delta === 1 ? "Hôm qua" : weekdayVN(day);
  const date = delta === 0 || delta === 1 ? `${weekdayVN(day)}, ${formatDate(day)}` : formatDate(day);
  return { title, date };
}

/** Tuổi sự cố = số ngày lịch (giờ VN) từ lúc xảy ra đến nay, tối thiểu 0. */
export function incidentAgeDays(occurredAt: Date, now: Date = new Date()): number {
  return Math.max(0, diffDays(dayKeyVN(occurredAt), dayKeyVN(now)));
}

export const formatAge = (days: number) => (days <= 0 ? "Hôm nay" : `${days} ngày`);

/** Date → giá trị ô datetime-local theo giờ VN: "2026-11-28T14:05". */
export function toVNLocalInput(d: Date): string {
  return new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 16);
}

/** "2026-11-28T14:05" (giờ VN) → Date. Sai định dạng → null. */
export function parseVNLocalInput(s: string): Date | null {
  const m = s.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? "00"}+07:00`);
  if (Number.isNaN(d.getTime())) return null;
  // Chặn ngày không tồn tại (vd 31/02) bị Date tự đẩy sang tháng sau
  if (toVNLocalInput(d).slice(0, 10) !== `${m[1]}-${m[2]}-${m[3]}`) return null;
  return d;
}

/** Khoảng [đầu tháng, đầu tháng sau) theo giờ VN của thời điểm now. */
export function monthRangeVN(now: Date = new Date()): { period: string; start: Date; end: Date } {
  const period = currentPeriod(now);
  return {
    period,
    start: new Date(`${period}-01T00:00:00+07:00`),
    end: new Date(`${shiftPeriod(period, 1)}-01T00:00:00+07:00`),
  };
}

// ===================== Hiển thị =====================

/** Rút gọn nội dung 1 dòng. */
export function excerpt(text: string | null | undefined, max = 160): string {
  if (!text) return "";
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}

/** Thứ tự ưu tiên mức độ (nhỏ = nặng hơn). */
export const severityRank = (s: LogSeverity) => SEVERITIES_DESC.indexOf(s);

/** Sắp xếp sự cố chưa xong: nặng trước, cũ trước. */
export function sortUnresolved<T extends { severity: LogSeverity; occurredAt: Date }>(items: T[]): T[] {
  return [...items].sort((a, b) => severityRank(a.severity) - severityRank(b.severity)
    || a.occurredAt.getTime() - b.occurredAt.getTime());
}

/** Liên kết tới đối tượng gốc của nhật ký hệ thống. */
export function refLink(refType: string | null | undefined, refId: string | null | undefined): { href: string; label: string } | null {
  if (!refType || !isUuid(refId)) return null;
  switch (refType) {
    case "contract": return { href: `/contracts/${refId}`, label: "Xem hợp đồng" };
    case "invoice": return { href: `/invoices/${refId}`, label: "Xem hóa đơn" };
    case "room": return { href: `/rooms/${refId}`, label: "Xem phòng" };
    default: return null;
  }
}

// ===================== Ảnh =====================

export const MAX_PHOTOS_PER_UPLOAD = 10;
export const MAX_PHOTOS_PER_ENTRY = 40;
export const MAX_PHOTO_BYTES = 1.5 * 1024 * 1024; // khớp giới hạn lưu ảnh (core/storage) — ảnh đã nén ở trình duyệt
/** Tổng dung lượng 1 lần gửi (giới hạn body Server Action là 10MB). */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // Vercel giới hạn ~4.5MB mỗi yêu cầu
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"];

/** Kiểm tra danh sách ảnh trước khi lưu. Trả về thông báo lỗi hoặc null. */
export function validatePhotos(files: { size: number; type: string }[]): string | null {
  if (files.length > MAX_PHOTOS_PER_UPLOAD) return `Tối đa ${MAX_PHOTOS_PER_UPLOAD} ảnh mỗi lần.`;
  for (const f of files) {
    if (!PHOTO_TYPES.includes(f.type)) return "Chỉ nhận ảnh JPG, PNG, WEBP hoặc HEIC.";
    if (f.size <= 0) return "Có ảnh bị rỗng, vui lòng chọn lại.";
    if (f.size > MAX_PHOTO_BYTES) return "Mỗi ảnh tối đa 1,5MB sau khi nén.";
  }
  const total = files.reduce((a, f) => a + f.size, 0);
  if (total > MAX_UPLOAD_BYTES) return "Tổng dung lượng ảnh quá lớn (tối đa ~4MB mỗi lần gửi). Hãy bớt ảnh hoặc gửi làm nhiều lần.";
  return null;
}

/** Gợi ý tiêu đề nhanh theo loại (bấm 1 chạm trên điện thoại). */
export const QUICK_TITLES: Partial<Record<ManualCategory, string[]>> = {
  incident: ["Rò rỉ nước", "Mất điện", "Tắc cống / bồn cầu", "Hỏng khóa cửa", "Máy lạnh không lạnh", "Thấm dột trần"],
  maintenance: ["Bảo trì máy lạnh", "Thay bóng đèn", "Sửa vòi nước", "Bảo trì máy bơm", "Sơn sửa tường"],
  inspection: ["Kiểm tra phòng trước khi giao", "Kiểm tra phòng khi trả", "Kiểm tra định kỳ"],
  safety: ["Kiểm tra bình chữa cháy", "Kiểm tra đèn exit / sự cố", "Kiểm tra hệ thống báo cháy"],
  cleaning: ["Vệ sinh hành lang", "Vệ sinh bể nước", "Thu gom rác"],
};
