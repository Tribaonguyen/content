/**
 * Schema zod cho dữ liệu nhập của module Sale. Tiền đọc kiểu "4tr5" qua parseMoney; SĐT đã chuẩn hóa.
 */
import { z } from "zod";
import { parseMoney } from "@/core/format";
import { LEAD_SOURCES, LOST_REASONS, REJECT_REASONS, ROOM_TYPES, TENANT_SEGMENTS, VIEWING_OUTCOME } from "@/core/labels";
import {
  DEPOSIT_HOLDERS, FEATURE_CHIPS, HOLD_MAX_HOURS, PIPELINE_STAGES, SHARE_MAX_ITEMS, UUID_RE,
  chipsToNeeds, isValidPhone, normalizePhone, parseItemRef, parseLocalDateTime, parsePolicyForm,
} from "./logic";

const keysOf = (o: Record<string, unknown>) => Object.keys(o) as [string, ...string[]];
const blank = (v: unknown) => (typeof v === "string" ? (v.trim() === "" ? undefined : v.trim()) : v ?? undefined);

/**
 * FormData → object; các key trong `multi` luôn là mảng (chip chọn nhiều), còn lại lấy giá trị cuối, chuỗi rỗng → undefined.
 */
export function formInput(fd: FormData, multi: string[] = []): Record<string, string | string[] | undefined> {
  const out: Record<string, string | string[] | undefined> = {};
  for (const k of multi) out[k] = [];
  for (const [k, v] of fd.entries()) {
    if (typeof v !== "string" || k.startsWith("$ACTION")) continue;
    const t = v.trim();
    if (multi.includes(k)) {
      if (t) (out[k] as string[]).push(t);
    } else out[k] = t === "" ? undefined : t;
  }
  return out;
}

export const uuid = z.string({ error: "Thiếu mã" }).regex(UUID_RE, "Mã không hợp lệ");
const optUuid = z.preprocess(blank, uuid.optional());
const optText = (max: number) => z.preprocess(blank, z.string().max(max, `Tối đa ${max} ký tự`).optional());
const reqText = (label: string, min: number, max: number) =>
  z.preprocess(blank, z.string({ error: `Nhập ${label}` }).min(min, `${label[0].toUpperCase()}${label.slice(1)} quá ngắn`).max(max, `Tối đa ${max} ký tự`));

const toMoney = (v: unknown) => {
  if (typeof v === "number") return v;
  const b = blank(v);
  if (typeof b !== "string") return b;
  return parseMoney(b) ?? Number.NaN;
};
const moneyValue = (label: string) =>
  z.number({ error: `${label} không hợp lệ (vd 4tr5, 4.500.000)` }).int().min(0, `${label} không được âm`).max(100_000_000_000, `${label} quá lớn`);
const money = (label: string) => z.preprocess(toMoney, moneyValue(label));
const optMoney = (label: string) => z.preprocess(toMoney, moneyValue(label).optional());

const int = (label: string, min: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? undefined : Number(v)) : v),
    z.number({ error: `Nhập ${label}` }).int(`${label} phải là số nguyên`).min(min, `${label} tối thiểu ${min}`).max(max, `${label} tối đa ${max}`),
  );
const optInt = (label: string, min: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? undefined : Number(v)) : v),
    z.number({ error: `${label} không hợp lệ` }).int(`${label} phải là số nguyên`).min(min, `${label} tối thiểu ${min}`).max(max, `${label} tối đa ${max}`).optional(),
  );

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ");
const optDate = z.preprocess(blank, isoDate.optional());

const phone = z.preprocess(
  (v) => { const b = blank(v); return typeof b === "string" ? normalizePhone(b) : b; },
  z.string({ error: "Nhập số điện thoại" }).refine(isValidPhone, "Số điện thoại không hợp lệ (vd 0901 234 567)"),
);

const chipIds = FEATURE_CHIPS.map((c) => c.id) as [string, ...string[]];
const chips = z.array(z.enum(chipIds)).default([]);
/** Danh sách chuỗi (chip + ô nhập tự do cách nhau dấu phẩy), bỏ trùng không phân biệt hoa thường. */
const stringList = (max: number, each = 80) => z.preprocess(
  (v) => {
    const arr = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
    const out: string[] = [];
    for (const x of arr.flatMap((s) => String(s).split(","))) {
      const t = x.trim();
      if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
    }
    return out;
  },
  z.array(z.string().max(each, `Tối đa ${each} ký tự`)).max(max, `Tối đa ${max} khu vực`),
);

const localDateTime = (label: string) =>
  z.preprocess(blank, z.string({ error: `Chọn ${label}` }).transform((v, ctx) => {
    const d = parseLocalDateTime(v);
    if (!d) { ctx.addIssue({ code: "custom", message: `${label[0].toUpperCase()}${label.slice(1)} không hợp lệ` }); return z.NEVER; }
    return d;
  }));

/* ============================== Khách tiềm năng ============================== */

export const leadSchema = z.object({
  fullName: reqText("tên khách", 2, 120),
  phone,
  zalo: optText(40),
  source: z.preprocess(blank, z.enum(keysOf(LEAD_SOURCES)).optional()),
  segment: z.preprocess(blank, z.enum(keysOf(TENANT_SEGMENTS)).optional()),
  budgetMin: optMoney("Ngân sách từ"),
  budgetMax: optMoney("Ngân sách đến"),
  desiredAreas: stringList(10),
  roomTypes: z.array(z.enum(keysOf(ROOM_TYPES))).default([]),
  workplace: optText(200),
  moveInDate: optDate,
  occupants: z.preprocess((v) => blank(v) ?? 1, int("Số người", 1, 20)),
  vehicles: z.preprocess((v) => blank(v) ?? 0, int("Số xe", 0, 20)),
  mustHave: chips,
  niceToHave: chips,
  note: optText(2000),
}).superRefine((v, ctx) => {
  if (v.budgetMin != null && v.budgetMax != null && v.budgetMin > v.budgetMax) {
    ctx.addIssue({ code: "custom", path: ["budgetMax"], message: "Ngân sách đến phải ≥ ngân sách từ" });
  }
}).transform((v) => {
  const mustHave = chipsToNeeds(v.mustHave);
  const niceToHave = chipsToNeeds(v.niceToHave.filter((c) => !v.mustHave.includes(c)));
  return { ...v, needs: { mustHave, niceToHave } };
});
export type LeadInput = z.output<typeof leadSchema>;
export const LEAD_MULTI = ["desiredAreas", "roomTypes", "mustHave", "niceToHave"];

export const stageSchema = z.object({
  stage: z.enum(PIPELINE_STAGES, { error: "Chọn giai đoạn" }),
  lostReason: z.preprocess(blank, z.enum(keysOf(LOST_REASONS)).optional()),
  note: optText(1000),
}).superRefine((v, ctx) => {
  if (v.stage === "lost" && !v.lostReason) ctx.addIssue({ code: "custom", path: ["lostReason"], message: "Chọn lý do thất bại" });
});
export type StageInput = z.output<typeof stageSchema>;

export const activitySchema = z.object({
  type: z.enum(["note", "call", "zalo"], { error: "Chọn loại hoạt động" }),
  content: reqText("nội dung", 1, 2000),
});

export const assignSchema = z.object({ ownerId: z.preprocess(blank, uuid.optional()) });

/* ============================== Giữ chỗ ============================== */

const itemRef = z.string({ error: "Thiếu mặt hàng" }).transform((v, ctx) => {
  const r = parseItemRef(v);
  if (!r) { ctx.addIssue({ code: "custom", message: "Mặt hàng không hợp lệ" }); return z.NEVER; }
  return r;
});

export const holdSchema = z.object({
  item: itemRef,
  leadId: optUuid,
  hours: z.preprocess((v) => blank(v) ?? 2, int("Số giờ giữ", 1, HOLD_MAX_HOURS)),
  note: optText(300),
});
export type HoldInput = z.output<typeof holdSchema>;

/* ============================== Lịch xem ============================== */

export const viewingSchema = z.object({
  leadId: uuid,
  item: itemRef,
  scheduledAt: localDateTime("thời gian xem"),
  note: optText(500),
});
export type ViewingInput = z.output<typeof viewingSchema>;

export const viewingResultSchema = z.object({
  status: z.enum(["done", "no_show", "cancelled", "scheduled"], { error: "Chọn kết quả" }),
  outcome: z.preprocess(blank, z.enum(keysOf(VIEWING_OUTCOME)).optional()),
  rejectReasons: z.array(z.enum(keysOf(REJECT_REASONS))).default([]),
  feedback: optText(1000),
}).superRefine((v, ctx) => {
  if (v.status === "done" && !v.outcome) ctx.addIssue({ code: "custom", path: ["outcome"], message: "Chọn phản hồi của khách" });
}).transform((v) => ({
  ...v,
  outcome: v.status === "done" ? v.outcome ?? null : null,
  rejectReasons: v.status === "done" ? v.rejectReasons : [],
}));
export type ViewingResultInput = z.output<typeof viewingResultSchema>;

/* ============================== Bộ sưu tập gửi khách ============================== */

export const shareSchema = z.object({
  leadId: optUuid,
  title: z.preprocess((v) => blank(v) ?? "Phòng phù hợp cho anh/chị", z.string().max(120, "Tiêu đề tối đa 120 ký tự")),
  message: optText(1000),
  items: z.array(itemRef).min(1, "Chọn ít nhất 1 phòng").max(SHARE_MAX_ITEMS, `Tối đa ${SHARE_MAX_ITEMS} phòng mỗi lần gửi`),
});
export type ShareInput = z.output<typeof shareSchema>;

export const addToCollectionSchema = z.object({ collectionId: uuid, item: itemRef });

/** Form đặt lịch xem trên trang công khai. */
export const publicBookingSchema = z.object({
  ref: uuid,
  fullName: reqText("họ tên", 2, 80),
  phone,
  preferredAt: localDateTime("thời gian mong muốn"),
  note: optText(300),
  website: z.preprocess(blank, z.string().max(0, "Yêu cầu không hợp lệ").optional()), // bẫy bot (ô ẩn)
});
export type PublicBookingInput = z.output<typeof publicBookingSchema>;

/* ============================== Chốt & hoa hồng ============================== */

export const dealSchema = z.object({
  leadId: uuid,
  item: itemRef,
  rentAmount: optMoney("Tiền phòng"),
  depositAmount: optMoney("Tiền cọc"),
  depositReceivedBy: z.preprocess(blank, z.enum(DEPOSIT_HOLDERS).optional()),
  termMonths: optInt("Thời hạn", 1, 120),
  moveInDate: optDate,
  commissionPct: optInt("% hoa hồng", 0, 300),
  salesSharePct: optInt("% phần sale", 0, 100),
  closedAt: optDate,
  note: optText(1000),
});
export type DealInput = z.output<typeof dealSchema>;

export const commissionSchema = z.object({
  commissionReceived: money("Hoa hồng đã nhận"),
  note: optText(500),
});

export const cancelDealSchema = z.object({ reason: reqText("lý do hủy", 3, 500) });

/* ============================== Chính sách sale (bảng hàng) ============================== */

const policyText = z.preprocess((v) => (typeof v === "string" ? v : ""), z.string().max(4000, "Quá dài"));
/** Form chính sách: danh sách mỗi dòng 1 mục; phí "Tên | Giá"; hoa hồng "6 tháng | 50". */
export const policySchema = z.object({
  fees: policyText, amenities: policyText, furniture: policyText, deposit: policyText,
  occupancy: policyText, rules: policyText, commission: policyText, note: policyText,
}).superRefine((v, ctx) => {
  const { errors } = parsePolicyForm(v);
  for (const [k, msg] of Object.entries(errors)) ctx.addIssue({ code: "custom", path: [k], message: msg });
}).transform((v) => parsePolicyForm(v).policy);
