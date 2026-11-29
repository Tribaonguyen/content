/**
 * Schema zod cho form nhật ký (dùng ở service — chạy được trong test).
 */
import { z } from "zod";
import { parseMoney } from "@/core/format";
import { MANUAL_CATEGORIES, SEVERITIES, STATUSES, UUID_PATTERN, parseVNLocalInput } from "./logic";

const DAY_MS = 86_400_000;
const MAX_COST = 10_000_000_000; // 10 tỷ — chặn gõ nhầm

/** Chuỗi rỗng → undefined (ô form để trống). */
const blank = (v: unknown) => (v === null || (typeof v === "string" && v.trim() === "") ? undefined : v);

const optionalId = (msg: string) => z.preprocess(blank, z.string().regex(UUID_PATTERN, msg).optional());

const optionalText = (max: number, label: string) =>
  z.preprocess(blank, z.string().trim().max(max, `${label} tối đa ${max} ký tự`).optional());

/** Tiền: nhận "350k", "1tr2", "1.200.000" hoặc số. Trống → undefined. */
const money = z.preprocess(
  (v) => {
    const b = blank(v);
    if (b === undefined) return undefined;
    if (typeof b === "number") return b;
    const n = parseMoney(String(b));
    return n === null ? Number.NaN : n;
  },
  z.number({ error: "Số tiền không hợp lệ (vd: 350k, 1tr2, 1.200.000)" })
    .int("Số tiền phải là số nguyên")
    .min(0, "Chi phí không được âm")
    .max(MAX_COST, "Chi phí quá lớn, vui lòng kiểm tra lại")
    .optional(),
);

/** Thời điểm xảy ra: ô datetime-local (giờ VN) hoặc Date. Trống → undefined (= bây giờ). */
const occurredAt = z.preprocess(
  (v) => {
    const b = blank(v);
    if (b === undefined || b instanceof Date) return b;
    return parseVNLocalInput(String(b)) ?? new Date(Number.NaN);
  },
  z.date({ error: "Thời điểm không hợp lệ" })
    .refine((d) => d.getTime() >= Date.UTC(2000, 0, 1), "Thời điểm không hợp lệ")
    .refine((d) => d.getTime() <= Date.now() + DAY_MS, "Thời điểm không được ở tương lai")
    .optional(),
);

export const createEntrySchema = z.object({
  buildingId: z.preprocess(blank, z.string({ error: "Chọn tòa nhà" }).regex(UUID_PATTERN, "Chọn tòa nhà")),
  roomId: optionalId("Phòng không hợp lệ"),
  category: z.preprocess(blank, z.enum(MANUAL_CATEGORIES, { error: "Chọn loại nhật ký hợp lệ (không ghi tay được loại hệ thống)" })),
  severity: z.preprocess(blank, z.enum(SEVERITIES, { error: "Mức độ không hợp lệ" }).default("normal")),
  title: z.preprocess(blank, z.string({ error: "Nhập tiêu đề" }).trim().min(1, "Nhập tiêu đề").max(200, "Tiêu đề tối đa 200 ký tự")),
  content: optionalText(5000, "Nội dung"),
  occurredAt,
  cost: money,
  assignedTo: optionalId("Người phụ trách không hợp lệ"),
  status: z.preprocess(blank, z.enum(STATUSES, { error: "Trạng thái không hợp lệ" }).optional()),
});
export type CreateEntryInput = z.output<typeof createEntrySchema>;

export const resolveSchema = z.object({
  resolutionNote: z.preprocess(
    blank,
    z.string({ error: "Ghi chú kết quả xử lý là bắt buộc" }).trim().min(1, "Ghi chú kết quả xử lý là bắt buộc").max(5000, "Ghi chú tối đa 5000 ký tự"),
  ),
  /** Trống = giữ nguyên chi phí hiện có. */
  cost: money,
});
export type ResolveInput = z.output<typeof resolveSchema>;

export const reopenSchema = z.object({
  reason: optionalText(1000, "Lý do"),
});
