/**
 * Schema zod cho form tòa nhà & phòng (thuần — dùng cho server action, service và test).
 * Đầu vào là object chuỗi từ formToObject (chuỗi rỗng đã thành undefined).
 */
import { z } from "zod";
import { parseMoney } from "@/core/format";
import { BANKS, PROPERTY_TYPES, ROOM_FEATURES, ROOM_TYPES } from "@/core/labels";
import { BULK_MAX_FLOOR, BULK_MAX_ROOMS, FEATURE_KEYS, toBankAccountName } from "./logic";
import { validateFolderUrl } from "@/modules/media/logic";

const keysOf = (o: Record<string, unknown>) => Object.keys(o) as [string, ...string[]];

const requiredText = (label: string, max = 200) =>
  z.string({ error: `Nhập ${label}` }).trim().min(1, `Nhập ${label}`).max(max, `${label} tối đa ${max} ký tự`);

const optionalText = (max = 500) =>
  z.string().trim().max(max, `Tối đa ${max} ký tự`).optional().transform((v) => (v ? v : null));

const intField = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `Nhập ${label} (số)` })
    .int(`${label} phải là số nguyên`)
    .min(min, `${label} tối thiểu ${min}`)
    .max(max, `${label} tối đa ${max}`);

/** Ô tiền: chấp nhận "4tr2", "4.200.000", "500k". Bỏ trống → null (hoặc lỗi nếu bắt buộc). */
const money = (label: string, required = false) =>
  z
    .string()
    .optional()
    .transform((v, ctx): number | null => {
      if (v === undefined || v.trim() === "") {
        if (required) {
          ctx.addIssue({ code: "custom", message: `Nhập ${label}` });
          return z.NEVER;
        }
        return null;
      }
      const n = parseMoney(v);
      if (n === null || n < 0 || n > 100_000_000_000) {
        ctx.addIssue({ code: "custom", message: `${label} không hợp lệ (vd: 4tr2 hoặc 4.200.000)` });
        return z.NEVER;
      }
      return Math.round(n);
    });

const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on" || v === "true" || v === "1");

/**
 * Link thư mục ảnh Google Drive (module media). Form gửi kèm `hasPhotoFolderUrl=1` để phân biệt
 * "xóa trắng ô" (→ null) với "form không có ô này" (→ undefined = giữ nguyên).
 */
const photoFolderUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v, ctx): string | undefined => {
    if (!v) return undefined;
    const r = validateFolderUrl(v);
    if (!r.ok) {
      ctx.addIssue({ code: "custom", message: r.error });
      return z.NEVER;
    }
    return r.url;
  });
const photoFolderFields = { photoFolderUrl, hasPhotoFolderUrl: checkbox };

/** Giá trị cột photoFolderUrl cần ghi (undefined = không đụng tới). */
export function photoFolderValue(input: { photoFolderUrl?: string; hasPhotoFolderUrl?: boolean }): { photoFolderUrl?: string | null } {
  if (!input.hasPhotoFolderUrl) return {};
  return { photoFolderUrl: input.photoFolderUrl ?? null };
}

/* ============================== Tòa nhà ============================== */

export const buildingSchema = z.object({
  /** Bắt buộc khi tạo mới; khi sửa chỉ admin được đổi. */
  investorId: z.uuid({ error: "Chọn chủ đầu tư" }).optional(),
  code: z
    .string({ error: "Nhập mã tòa" })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,20}$/, "Mã tòa 2–20 ký tự, chỉ gồm chữ không dấu, số, - hoặc _"),
  name: requiredText("tên tòa"),
  propertyType: z.enum(keysOf(PROPERTY_TYPES), { error: "Chọn loại hình" }),
  address: requiredText("địa chỉ", 300),
  wardNew: optionalText(120),
  wardOld: optionalText(120),
  districtOld: optionalText(120),
  city: z.string().trim().max(120).optional().transform((v) => v || "TP. Hồ Chí Minh"),
  marketZone: optionalText(200),
  floors: intField("Số tầng", 1, 200),
  billingDay: intField("Ngày chốt", 1, 28),
  dueDay: intField("Hạn thanh toán", 1, 28),
  prorateRent: checkbox,
  bankBin: z
    .string()
    .optional()
    .refine((v) => !v || BANKS.some((b) => b.bin === v), "Ngân hàng không hợp lệ")
    .transform((v) => v || null),
  bankAccountNo: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z]{4,30}$/, "Số tài khoản 4–30 ký tự, không khoảng trắng")
    .optional()
    .transform((v) => v || null),
  bankAccountName: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v ? toBankAccountName(v) : null)),
  managerName: optionalText(120),
  managerPhone: z
    .string()
    .trim()
    .regex(/^[0-9+ .()-]{8,20}$/, "Số điện thoại không hợp lệ")
    .optional()
    .transform((v) => v || null),
  note: optionalText(2000),
  ...photoFolderFields,
});
export type BuildingInput = z.output<typeof buildingSchema>;

/* ============================== Phòng ============================== */

const roomCode = z
  .string({ error: "Nhập mã phòng" })
  .transform((v) => v.replace(/\s+/g, "").toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9._-]{1,20}$/, "Mã phòng 1–20 ký tự, chỉ gồm chữ không dấu, số, . - _"));

const roomType = z.enum(keysOf(ROOM_TYPES), { error: "Chọn loại phòng" });

const areaM2 = z
  .string()
  .optional()
  .transform((v, ctx): number | null => {
    if (!v) return null;
    const n = Number(v.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0 || n > 100_000) {
      ctx.addIssue({ code: "custom", message: "Diện tích không hợp lệ (m²)" });
      return z.NEVER;
    }
    return Math.round(n * 100) / 100;
  });

const featuresSchema = z
  .record(z.string(), z.string())
  .default({})
  .refine(
    (f) =>
      Object.entries(f).every(
        ([k, v]) => (FEATURE_KEYS as string[]).includes(k) && v in (ROOM_FEATURES[k as keyof typeof ROOM_FEATURES].options as object),
      ),
    "Đặc điểm không hợp lệ",
  );

const roomFields = {
  roomType,
  areaM2,
  listPrice: money("giá niêm yết", true),
  floorPrice: money("giá sàn"),
  /** Bỏ trống → bằng giá niêm yết (1 tháng tiền phòng). */
  depositAmount: money("tiền cọc"),
  maxOccupants: intField("Số người tối đa", 1, 50),
};

const floorPriceRule = (v: { listPrice: number | null; floorPrice: number | null }) =>
  v.floorPrice === null || v.listPrice === null || v.floorPrice <= v.listPrice;
const floorPriceIssue = { message: "Giá sàn không được cao hơn giá niêm yết", path: ["floorPrice"] };

export const roomSchema = z
  .object({
    code: roomCode,
    floor: intField("Tầng", -5, 200),
    ...roomFields,
    features: featuresSchema,
    note: optionalText(2000),
    ...photoFolderFields,
  })
  .refine(floorPriceRule, floorPriceIssue);
export type RoomInput = z.output<typeof roomSchema>;

export const createRoomSchema = z.object({ buildingId: z.uuid({ error: "Thiếu tòa nhà" }) });

/* ============================== Tạo nhanh nhiều phòng ============================== */

export const bulkRoomsSchema = z
  .object({
    buildingId: z.uuid({ error: "Thiếu tòa nhà" }),
    floorFrom: intField("Từ tầng", 0, BULK_MAX_FLOOR),
    floorTo: intField("Đến tầng", 0, BULK_MAX_FLOOR),
    perFloor: intField("Số phòng mỗi tầng", 1, 99),
    startNumber: intField("Số bắt đầu", 1, 99).default(1),
    prefix: z
      .string()
      .optional()
      .transform((v) => (v ?? "").replace(/\s+/g, "").toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9-]{0,5}$/, "Tiền tố tối đa 5 ký tự chữ/số")),
    ...roomFields,
  })
  .refine((v) => v.floorTo >= v.floorFrom, { message: "“Đến tầng” phải ≥ “Từ tầng”", path: ["floorTo"] })
  .refine((v) => v.startNumber + v.perFloor - 1 <= 99, {
    message: "Số phòng cuối mỗi tầng vượt quá 99 (mã chỉ có 2 chữ số)",
    path: ["perFloor"],
  })
  .refine((v) => (v.floorTo - v.floorFrom + 1) * v.perFloor <= BULK_MAX_ROOMS, {
    message: `Mỗi lần tạo tối đa ${BULK_MAX_ROOMS} phòng`,
    path: ["perFloor"],
  })
  .refine(floorPriceRule, floorPriceIssue);
export type BulkRoomsInput = z.output<typeof bulkRoomsSchema>;

/* ============================== Đổi trạng thái thủ công ============================== */

export const roomStatusSchema = z.object({
  roomId: z.uuid({ error: "Thiếu phòng" }),
  status: z.enum(["maintenance", "vacant"], { error: "Trạng thái không hợp lệ" }),
  reason: optionalText(500),
});
export type RoomStatusInput = z.output<typeof roomStatusSchema>;
