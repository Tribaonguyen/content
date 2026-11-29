/**
 * Schema zod cho dữ liệu nhập của module Khách hàng & Hợp đồng.
 * Output đã chuẩn hóa: tiền là số nguyên VND (đọc "4tr2" qua parseMoney), SĐT/CCCD đã chuẩn hóa.
 */
import { z } from "zod";
import { parseMoney } from "@/core/format";
import { LEAD_SOURCES, TEMP_RESIDENCE, TENANT_SEGMENTS } from "@/core/labels";
import {
  UUID_RE, isValidISODate, isValidIdNumber, isValidPhone, normalizeIdNumber, normalizePhone,
} from "./logic";

const keysOf = (o: Record<string, unknown>) => Object.keys(o) as [string, ...string[]];

/** Chuỗi rỗng/khoảng trắng → undefined; chuỗi khác → đã trim. */
const blank = (v: unknown) => (typeof v === "string" ? (v.trim() === "" ? undefined : v.trim()) : v ?? undefined);

export const uuidSchema = z.string({ error: "Thiếu mã" }).regex(UUID_RE, "Mã không hợp lệ");

export const optText = (max: number) =>
  z.preprocess(blank, z.string().max(max, `Tối đa ${max} ký tự`).optional());

const phoneValue = z.string({ error: "Nhập số điện thoại" }).refine(isValidPhone, "Số điện thoại không hợp lệ (8–12 chữ số)");
const idValue = z.string({ error: "Nhập số CCCD/hộ chiếu" }).refine(isValidIdNumber, "Số CCCD/hộ chiếu không hợp lệ (6–20 chữ/số)");
const normPhone = (v: unknown) => { const b = blank(v); return typeof b === "string" ? normalizePhone(b) : b; };
const normId = (v: unknown) => { const b = blank(v); return typeof b === "string" ? normalizeIdNumber(b) : b; };

export const optPhone = z.preprocess(normPhone, phoneValue.optional());
export const reqPhone = z.preprocess(normPhone, phoneValue);
export const optIdNumber = z.preprocess(normId, idValue.optional());
export const reqIdNumber = z.preprocess(normId, idValue);

export const isoDate = (label: string) =>
  z.preprocess(blank, z.string({ error: `Chọn ${label}` }).refine(isValidISODate, `${label[0].toUpperCase()}${label.slice(1)} không hợp lệ`));
export const optIsoDate = (label: string) =>
  z.preprocess(blank, z.string().refine(isValidISODate, `${label} không hợp lệ`).optional());

const moneyValue = (label: string) =>
  z.number({ error: `${label[0].toUpperCase()}${label.slice(1)} không hợp lệ (vd 4tr2, 4.200.000)` })
    .int(`${label} phải là số nguyên`)
    .min(0, `${label} không được âm`)
    .max(100_000_000_000, `${label} quá lớn`);
const toMoney = (v: unknown) => {
  if (typeof v === "number") return v;
  const b = blank(v);
  if (typeof b !== "string") return b;
  return parseMoney(b) ?? Number.NaN;
};
export const money = (label: string) => z.preprocess(toMoney, moneyValue(label));
export const optMoney = (label: string) => z.preprocess(toMoney, moneyValue(label).optional());

const intIn = (label: string, min: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? undefined : Number(v)) : v),
    z.number({ error: `Nhập ${label}` }).int(`${label} phải là số nguyên`).min(min, `${label} tối thiểu ${min}`).max(max, `${label} tối đa ${max}`),
  );

const bool = z.preprocess((v) => v === true || v === "on" || v === "true" || v === "1", z.boolean());

/* ============================== Khách thuê ============================== */

export const tenantSchema = z.object({
  buildingId: uuidSchema,
  fullName: z.preprocess(blank, z.string({ error: "Nhập họ tên" }).min(2, "Họ tên quá ngắn").max(120, "Họ tên quá dài")),
  phone: optPhone,
  email: z.preprocess(blank, z.email("Email không hợp lệ").max(200).optional()),
  idNumber: optIdNumber,
  idIssuedDate: optIsoDate("Ngày cấp"),
  dateOfBirth: optIsoDate("Ngày sinh"),
  gender: z.preprocess(blank, z.enum(["nam", "nu", "khac"]).optional()),
  nationality: z.preprocess(blank, z.string().max(60).default("Việt Nam")),
  permanentAddress: optText(300),
  occupation: optText(120),
  workplace: optText(200),
  segment: z.preprocess(blank, z.enum(keysOf(TENANT_SEGMENTS)).optional()),
  vehiclePlates: optText(200),
  emergencyContact: optText(300),
  tempResidenceStatus: z.preprocess(blank, z.enum(keysOf(TEMP_RESIDENCE)).default("chua_dang_ky")),
  source: z.preprocess(blank, z.enum(keysOf(LEAD_SOURCES)).optional()),
  note: optText(2000),
});
export type TenantInput = z.output<typeof tenantSchema>;

export const tempResidenceSchema = z.object({
  tenantId: uuidSchema,
  status: z.enum(keysOf(TEMP_RESIDENCE), { error: "Trạng thái tạm trú không hợp lệ" }),
});

/* ============================== Hợp đồng ============================== */

/** Người ở cùng tạo mới (tối thiểu họ tên). */
export const personSchema = z.object({
  fullName: z.preprocess(blank, z.string({ error: "Nhập họ tên" }).min(2, "Họ tên quá ngắn").max(120)),
  phone: optPhone,
  idNumber: optIdNumber,
});
/** Khách đứng tên tạo mới: bắt buộc họ tên + SĐT + CCCD. */
export const primaryPersonSchema = personSchema.extend({ phone: reqPhone, idNumber: reqIdNumber });
export type PersonInput = z.output<typeof personSchema>;

export const serviceLineSchema = z.object({
  serviceId: uuidSchema,
  quantity: z.preprocess((v) => (v === "" || v === undefined || v === null ? 1 : Number(v)), z.number({ error: "Số lượng không hợp lệ" }).min(0, "Số lượng không được âm").max(999, "Số lượng quá lớn")),
  unitPrice: optMoney("giá riêng"),
});
export type ServiceLineInput = z.output<typeof serviceLineSchema>;

export const createContractSchema = z.object({
  roomId: uuidSchema,
  tenantMode: z.enum(["existing", "new"]),
  tenantId: z.preprocess(blank, uuidSchema.optional()),
  newTenant: primaryPersonSchema.optional(),
  occupantIds: z.array(uuidSchema).max(20).default([]),
  newOccupants: z.array(personSchema).max(20).default([]),
  startDate: isoDate("ngày bắt đầu"),
  termMonths: intIn("Số tháng", 1, 120),
  rentAmount: money("tiền phòng"),
  depositAmount: money("tiền cọc"),
  occupants: intIn("Số người ở", 1, 50),
  confirmOverCapacity: bool.default(false),
  services: z.array(serviceLineSchema).max(50).default([]),
  note: optText(2000),
}).superRefine((v, ctx) => {
  if (v.tenantMode === "existing" && !v.tenantId) {
    ctx.addIssue({ code: "custom", path: ["tenantId"], message: "Chọn khách đứng tên hợp đồng" });
  }
  if (v.tenantMode === "new" && !v.newTenant) {
    ctx.addIssue({ code: "custom", path: ["newTenant", "fullName"], message: "Nhập thông tin khách đứng tên" });
  }
});
export type CreateContractInput = z.output<typeof createContractSchema>;

export const noticeSchema = z.object({
  contractId: uuidSchema,
  noticeDate: isoDate("ngày báo trả"),
  moveOutDate: isoDate("ngày dự kiến trả"),
});
export type NoticeInput = z.output<typeof noticeSchema>;

export const extendSchema = z.object({
  contractId: uuidSchema,
  newEndDate: isoDate("ngày kết thúc mới"),
  newRent: optMoney("tiền phòng mới"),
});
export type ExtendInput = z.output<typeof extendSchema>;

export const updateServicesSchema = z.object({
  contractId: uuidSchema,
  services: z.array(serviceLineSchema.extend({ enabled: z.boolean() })).max(50),
});
export type UpdateServicesInput = z.output<typeof updateServicesSchema>;

export const addMemberSchema = z.object({
  contractId: uuidSchema,
  mode: z.enum(["existing", "new"]),
  tenantId: z.preprocess(blank, uuidSchema.optional()),
  person: personSchema.optional(),
}).superRefine((v, ctx) => {
  if (v.mode === "existing" && !v.tenantId) ctx.addIssue({ code: "custom", path: ["tenantId"], message: "Chọn khách" });
  if (v.mode === "new" && !v.person) ctx.addIssue({ code: "custom", path: ["person", "fullName"], message: "Nhập họ tên" });
});
export type AddMemberInput = z.output<typeof addMemberSchema>;

export const removeMemberSchema = z.object({ contractId: uuidSchema, tenantId: uuidSchema });

export const occupantsSchema = z.object({ contractId: uuidSchema, occupants: intIn("Số người ở", 1, 50) });

export const checkoutSchema = z.object({
  contractId: uuidSchema,
  moveOutDate: isoDate("ngày trả phòng"),
  deductions: z.array(z.object({
    amount: money("số tiền khấu trừ").refine((n) => n > 0, "Số tiền khấu trừ phải > 0"),
    note: z.preprocess(blank, z.string({ error: "Nhập lý do khấu trừ" }).max(300)),
  })).max(30).default([]),
  roomAfter: z.enum(["vacant", "maintenance"]).default("vacant"),
  note: optText(2000),
});
export type CheckoutInput = z.output<typeof checkoutSchema>;
