/**
 * MODULE CHỈ SỐ & HÓA ĐƠN — schema.
 */
import { sql } from "drizzle-orm";
import {
  pgTable, uuid, text, timestamp, bigint, integer, numeric, boolean, index, uniqueIndex, date, jsonb,
} from "drizzle-orm/pg-core";
import { buildings, rooms, users } from "./core";
import { contracts } from "./customers";

export const SERVICE_KINDS = ["metered", "per_person", "per_room", "per_unit"] as const;
export type ServiceKind = (typeof SERVICE_KINDS)[number];

/**
 * Bảng giá dịch vụ của tòa.
 *  - metered: tính theo chỉ số đồng hồ (điện kWh, nước m³)
 *  - per_person: theo số người (nước/người, rác/người)
 *  - per_room: cố định theo phòng (internet, phí quản lý)
 *  - per_unit: theo số lượng (xe máy, xe đạp điện)
 */
export const services = pgTable("services", {
  id: uuid("id").primaryKey().defaultRandom(),
  buildingId: uuid("building_id").notNull().references(() => buildings.id),
  code: text("code").notNull(), // dien | nuoc | internet | rac | xe | quan_ly ...
  name: text("name").notNull(),
  kind: text("kind").$type<ServiceKind>().notNull(),
  unit: text("unit").notNull(), // kWh | m³ | người | phòng | xe
  unitPrice: bigint("unit_price", { mode: "number" }).notNull(),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("services_building_code_uq").on(t.buildingId, t.code)]);

/** Chỉ số đồng hồ theo kỳ (period = YYYY-MM) cho dịch vụ metered. */
export const meterReadings = pgTable("meter_readings", {
  id: uuid("id").primaryKey().defaultRandom(),
  buildingId: uuid("building_id").notNull().references(() => buildings.id),
  roomId: uuid("room_id").notNull().references(() => rooms.id),
  serviceId: uuid("service_id").notNull().references(() => services.id),
  period: text("period").notNull(), // YYYY-MM
  previousValue: numeric("previous_value", { precision: 12, scale: 2, mode: "number" }).notNull(),
  currentValue: numeric("current_value", { precision: 12, scale: 2, mode: "number" }).notNull(),
  readingDate: date("reading_date").notNull(),
  note: text("note"),
  recordedBy: uuid("recorded_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("meter_readings_uq").on(t.roomId, t.serviceId, t.period),
  index("meter_readings_building_period_idx").on(t.buildingId, t.period),
]);

export const INVOICE_STATUSES = ["draft", "issued", "partially_paid", "paid", "void"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** Hóa đơn tiền phòng theo kỳ. Đã phát hành thì không sửa — chỉ hủy (void) và lập lại. */
export const invoices = pgTable("invoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull(), // HD-{mã tòa}-{YYYYMM}-{phòng}
  buildingId: uuid("building_id").notNull().references(() => buildings.id),
  roomId: uuid("room_id").notNull().references(() => rooms.id),
  contractId: uuid("contract_id").notNull().references(() => contracts.id),
  period: text("period").notNull(), // YYYY-MM
  issueDate: date("issue_date"),
  dueDate: date("due_date"),
  status: text("status").$type<InvoiceStatus>().notNull().default("draft"),
  subtotal: bigint("subtotal", { mode: "number" }).notNull().default(0),
  discount: bigint("discount", { mode: "number" }).notNull().default(0),
  total: bigint("total", { mode: "number" }).notNull().default(0),
  paidAmount: bigint("paid_amount", { mode: "number" }).notNull().default(0),
  note: text("note"),
  voidReason: text("void_reason"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("invoices_code_uq").on(t.code),
  index("invoices_building_period_idx").on(t.buildingId, t.period),
  index("invoices_contract_idx").on(t.contractId),
  index("invoices_status_idx").on(t.status),
  // Mỗi hợp đồng chỉ có 1 hóa đơn hiệu lực cho mỗi kỳ
  uniqueIndex("invoices_contract_period_uq").on(t.contractId, t.period).where(sql`${t.status} <> 'void'`),
]);

/** Dòng chi tiết hóa đơn. */
export const invoiceItems = pgTable("invoice_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // rent | service | other | discount
  serviceId: uuid("service_id"),
  description: text("description").notNull(),
  quantity: numeric("quantity", { precision: 12, scale: 2, mode: "number" }).notNull().default(1),
  unit: text("unit"),
  unitPrice: bigint("unit_price", { mode: "number" }).notNull().default(0),
  amount: bigint("amount", { mode: "number" }).notNull(),
  // Chi tiết: { previous, current } cho metered; { days, daysInMonth } cho tiền phòng lẻ ngày
  meta: jsonb("meta").$type<Record<string, unknown>>(),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [index("invoice_items_invoice_idx").on(t.invoiceId)]);

/** Phiếu thu. Không xóa — sai thì lập phiếu điều chỉnh (amount âm) kèm lý do. */
export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id),
  buildingId: uuid("building_id").notNull().references(() => buildings.id),
  amount: bigint("amount", { mode: "number" }).notNull(),
  method: text("method").notNull(), // bank | cash | qr
  paidAt: date("paid_at").notNull(),
  reference: text("reference"), // mã giao dịch ngân hàng
  note: text("note"),
  recordedBy: uuid("recorded_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("payments_invoice_idx").on(t.invoiceId)]);
