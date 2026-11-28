/**
 * MODULE KHÁCH HÀNG & HỢP ĐỒNG — schema (do lead định nghĩa, module agent không sửa cấu trúc).
 */
import { sql } from "drizzle-orm";
import {
  pgTable, uuid, text, timestamp, bigint, integer, numeric, index, uniqueIndex, date,
} from "drizzle-orm/pg-core";
import { buildings, rooms, users } from "./core";

/** Khách thuê. Gắn với tòa nơi đăng ký để lọc phạm vi. */
export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  buildingId: uuid("building_id").notNull().references(() => buildings.id),
  fullName: text("full_name").notNull(),
  phone: text("phone"), // DỮ LIỆU NHẠY CẢM
  email: text("email"),
  idNumber: text("id_number"), // CCCD/hộ chiếu — DỮ LIỆU NHẠY CẢM
  idIssuedDate: date("id_issued_date"),
  dateOfBirth: date("date_of_birth"),
  gender: text("gender"), // nam | nu | khac
  nationality: text("nationality").notNull().default("Việt Nam"),
  permanentAddress: text("permanent_address"), // DỮ LIỆU NHẠY CẢM
  occupation: text("occupation"),
  workplace: text("workplace"),
  segment: text("segment"), // sinh_vien | di_lam | cap_doi | gia_dinh | nuoc_ngoai | ngan_han | kinh_doanh
  vehiclePlates: text("vehicle_plates"),
  emergencyContact: text("emergency_contact"),
  tempResidenceStatus: text("temp_residence_status").notNull().default("chua_dang_ky"), // chua_dang_ky | da_dang_ky | khong_can
  source: text("source"), // kênh khách đến: facebook, zalo, tiktok, ctv, gioi_thieu, vang_lai
  note: text("note"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("tenants_building_idx").on(t.buildingId),
  index("tenants_phone_idx").on(t.phone),
]);

export const CONTRACT_STATUSES = ["active", "ended", "cancelled"] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

/** Hợp đồng thuê phòng. Mỗi phòng tối đa 1 hợp đồng active. */
export const contracts = pgTable("contracts", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull(), // HĐ-{mã tòa}-{phòng}-{yyMMdd}
  buildingId: uuid("building_id").notNull().references(() => buildings.id),
  roomId: uuid("room_id").notNull().references(() => rooms.id),
  primaryTenantId: uuid("primary_tenant_id").notNull().references(() => tenants.id),
  startDate: date("start_date").notNull(), // YYYY-MM-DD
  endDate: date("end_date"), // ngày hết hạn theo HĐ
  termMonths: integer("term_months"),
  rentAmount: bigint("rent_amount", { mode: "number" }).notNull(),
  depositAmount: bigint("deposit_amount", { mode: "number" }).notNull().default(0),
  depositStatus: text("deposit_status").notNull().default("held"), // held | refunded | partially_refunded | forfeited
  occupants: integer("occupants").notNull().default(1),
  status: text("status").$type<ContractStatus>().notNull().default("active"),
  // Trả phòng / quyết toán
  noticeDate: date("notice_date"), // ngày khách báo trả
  moveOutDate: date("move_out_date"), // ngày trả phòng thực tế
  depositRefundAmount: bigint("deposit_refund_amount", { mode: "number" }),
  depositDeduction: bigint("deposit_deduction", { mode: "number" }),
  settlementNote: text("settlement_note"),
  note: text("note"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("contracts_code_uq").on(t.code),
  index("contracts_room_idx").on(t.roomId),
  index("contracts_building_idx").on(t.buildingId),
  index("contracts_status_idx").on(t.status),
  // Mỗi phòng chỉ có tối đa 1 hợp đồng đang hiệu lực
  uniqueIndex("contracts_one_active_per_room_uq").on(t.roomId).where(sql`${t.status} = 'active'`),
]);

/** Người ở cùng trong hợp đồng (bao gồm cả người đứng tên với role = primary). */
export const contractMembers = pgTable("contract_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  contractId: uuid("contract_id").notNull().references(() => contracts.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  role: text("role").notNull().default("occupant"), // primary | occupant
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("contract_members_uq").on(t.contractId, t.tenantId)]);

/**
 * Dịch vụ áp dụng cho từng hợp đồng (tạo sẵn từ bảng giá dịch vụ của tòa khi lập HĐ).
 * quantity: dùng cho dịch vụ per_unit (vd: 2 xe máy) hoặc per_person (số người).
 * unitPrice: giá riêng cho HĐ này (null = dùng giá của tòa).
 */
export const contractServices = pgTable("contract_services", {
  id: uuid("id").primaryKey().defaultRandom(),
  contractId: uuid("contract_id").notNull().references(() => contracts.id, { onDelete: "cascade" }),
  serviceId: uuid("service_id").notNull(), // FK tới services (module billing) — ràng buộc ở tầng ứng dụng
  quantity: numeric("quantity", { precision: 10, scale: 2, mode: "number" }).notNull().default(1),
  unitPrice: bigint("unit_price", { mode: "number" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("contract_services_uq").on(t.contractId, t.serviceId)]);
