/**
 * CORE SCHEMA — dùng chung cho mọi module. Chỉ kiến trúc sư (lead) được sửa file này.
 * Quy ước:
 *  - Tiền: bigint VND (mode number). Cấm float/chuỗi kiểu "4tr1".
 *  - Mọi bảng nghiệp vụ có building_id để lọc phạm vi (scope) theo chủ đầu tư/tòa.
 *  - Không xóa cứng dữ liệu nghiệp vụ: dùng cột archived_at / status.
 */
import { sql } from "drizzle-orm";
import {
  pgTable, uuid, text, timestamp, bigint, integer, numeric, boolean, jsonb, index, uniqueIndex, customType,
} from "drizzle-orm/pg-core";

/** Cột nhị phân (ảnh lưu thẳng trong CSDL khi không có object storage). */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/**
 * CHÍNH SÁCH SALE của tòa (hiển thị ở "Bảng hàng" cho đội sale & tin đăng Zalo).
 * Mọi trường đều là chữ tự do do quản lý nhập — sale đọc nguyên văn.
 */
export type SalesPolicy = {
  fees?: { label: string; price: string }[]; // Điện 4.000đ/kWh, Nước 100.000đ/người...
  amenities?: string[]; // Máy giặt chung, Thang máy, Camera...
  furniture?: string[]; // Máy lạnh, Kệ bếp, Tủ quần áo...
  deposit?: string; // "Cọc giữ phòng tối thiểu 2.000.000đ, bổ sung sau 3 ngày; cọc ký quỹ 1 tháng"
  occupancy?: string; // "3 người/phòng · 2 xe/phòng"
  rules?: string[]; // Không nuôi thú cưng, Không nấu bếp gas...
  commissionTiers?: { term: string; pct: number }[]; // [{term:"6 tháng",pct:50},{term:"12 tháng",pct:80}]
  note?: string; // ghi chú (vd: khách hủy cọc chia 50/50 chủ nhà & sale)
};

const now = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** Chủ đầu tư (CĐT) — đơn vị sở hữu tài sản. Phân quyền dữ liệu theo CĐT. */
export const investors = pgTable("investors", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  phone: text("phone"),
  email: text("email"),
  note: text("note"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: now(),
}, (t) => [uniqueIndex("investors_code_uq").on(t.code)]);

/** Tòa nhà / nhà cho thuê. */
export const buildings = pgTable("buildings", {
  id: uuid("id").primaryKey().defaultRandom(),
  investorId: uuid("investor_id").notNull().references(() => investors.id),
  code: text("code").notNull(),
  name: text("name").notNull(),
  propertyType: text("property_type").notNull().default("chdv"), // chdv | nha_tro | nha_nguyen_can | mat_bang | van_phong
  address: text("address").notNull(),
  wardNew: text("ward_new"), // phường/xã theo đơn vị hành chính mới
  wardOld: text("ward_old"), // phường cũ (khách vẫn tìm theo tên cũ)
  districtOld: text("district_old"), // quận cũ
  city: text("city").notNull().default("TP. Hồ Chí Minh"),
  marketZone: text("market_zone"), // khu vực thị trường do team định nghĩa
  floors: integer("floors").notNull().default(1),
  // Cấu hình hóa đơn
  billingDay: integer("billing_day").notNull().default(1), // ngày chốt chỉ số/lập hóa đơn
  dueDay: integer("due_day").notNull().default(5), // hạn thanh toán (ngày trong tháng)
  prorateRent: boolean("prorate_rent").notNull().default(true), // tính tiền lẻ ngày khi vào/ra giữa tháng
  bankBin: text("bank_bin"), // mã BIN ngân hàng (VietQR)
  bankAccountNo: text("bank_account_no"),
  bankAccountName: text("bank_account_name"),
  // Bán hàng: tòa có cho đội sale phân phối không, hoa hồng sale (% 1 tháng tiền phòng), chính sách gửi sale
  allowDistribution: boolean("allow_distribution").notNull().default(true),
  salesCommissionPct: integer("sales_commission_pct"),
  salesNote: text("sales_note"),
  salesPolicy: jsonb("sales_policy").$type<SalesPolicy>(), // chính sách sale (bảng hàng)
  photoFolderUrl: text("photo_folder_url"), // link thư mục Google Drive ảnh tòa
  managerName: text("manager_name"),
  managerPhone: text("manager_phone"),
  note: text("note"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: now(),
}, (t) => [
  uniqueIndex("buildings_code_uq").on(t.code),
  index("buildings_investor_idx").on(t.investorId),
]);

export const ROOM_STATUSES = ["vacant", "reserved", "occupied", "notice", "maintenance"] as const;
export type RoomStatus = (typeof ROOM_STATUSES)[number];

/** Phòng / căn. */
export const rooms = pgTable("rooms", {
  id: uuid("id").primaryKey().defaultRandom(),
  buildingId: uuid("building_id").notNull().references(() => buildings.id),
  code: text("code").notNull(), // số phòng trong tòa: 101, 302, G03...
  floor: integer("floor").notNull().default(1),
  roomType: text("room_type").notNull().default("studio"), // studio | 1pn | 2pn | duplex | gac_lung | phong_tro | sleepbox | mat_bang | nguyen_can
  areaM2: numeric("area_m2", { precision: 8, scale: 2, mode: "number" }),
  listPrice: bigint("list_price", { mode: "number" }).notNull().default(0), // giá niêm yết / tháng
  floorPrice: bigint("floor_price", { mode: "number" }), // giá sàn (chỉ nội bộ)
  depositAmount: bigint("deposit_amount", { mode: "number" }).notNull().default(0), // cọc mặc định
  maxOccupants: integer("max_occupants").notNull().default(2),
  status: text("status").$type<RoomStatus>().notNull().default("vacant"),
  availableFrom: text("available_from"), // YYYY-MM-DD — ngày trống dự kiến (khi status = notice)
  // Đặc điểm: { window: 'troi'|'gieng_troi'|'khong', balcony, furniture: 'full'|'co_ban'|'trong', kitchen, washer: 'rieng'|'chung'|'khong', pet, ev, foreigner, freeHours }
  features: jsonb("features").$type<Record<string, string | boolean | number | null>>().notNull().default({}),
  photoFolderUrl: text("photo_folder_url"), // link thư mục Google Drive ảnh phòng
  note: text("note"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: now(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("rooms_building_code_uq").on(t.buildingId, t.code),
  index("rooms_status_idx").on(t.status),
]);

/**
 * Vai trò. 4 vai chính theo nhu cầu: admin (tất cả) · owner = CHỦ NHÀ (phòng trống, hư hỏng, khách vào, bill tháng)
 * · sales (phòng trống, giá, chính sách) · investor = NHÀ ĐẦU TƯ (đầu tư, chi phí, hoàn vốn, dòng tiền).
 * manager/accountant/technician là nhân sự vận hành nội bộ.
 */
export const ROLES = ["admin", "owner", "investor", "manager", "accountant", "technician", "sales"] as const;
export type Role = (typeof ROLES)[number];

/** Người dùng hệ thống. */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  phone: text("phone"),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<Role>().notNull(),
  active: boolean("active").notNull().default(true),
  /** Tài khoản được CẤP với mật khẩu tạm → bắt buộc đổi ở lần đăng nhập đầu. */
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  createdAt: now(),
}, (t) => [uniqueIndex("users_email_uq").on(sql`lower(${t.email})`)]);

/**
 * Phạm vi dữ liệu của user: mỗi dòng cấp quyền cho 1 CĐT (toàn bộ tòa của CĐT đó) HOẶC 1 tòa.
 * Admin không cần dòng nào (thấy tất cả).
 */
export const userScopes = pgTable("user_scopes", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  investorId: uuid("investor_id").references(() => investors.id),
  buildingId: uuid("building_id").references(() => buildings.id),
  createdAt: now(),
}, (t) => [index("user_scopes_user_idx").on(t.userId)]);

export const sessions = pgTable("sessions", {
  token: text("token").primaryKey(), // sha256 của token trong cookie
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: now(),
});

/** Nhật ký kiểm toán: mọi thay đổi liên quan tiền & quyền. Không bao giờ xóa. */
export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id),
  action: text("action").notNull(), // vd: invoice.issue, payment.create, contract.end
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  buildingId: uuid("building_id"),
  data: jsonb("data").$type<Record<string, unknown>>(),
  createdAt: now(),
}, (t) => [index("audit_entity_idx").on(t.entityType, t.entityId)]);

/**
 * File đính kèm dùng chung (ảnh phòng, ảnh tòa, ảnh nhật ký, ảnh đồng hồ...).
 * storage: disk (data/uploads — chỉ máy local) | db (bytes nằm ở cột data — bền vững trên Vercel)
 *        | blob (Vercel Blob, external_url) | drive (ảnh Google Drive, external_url + drive_file_id; không tốn dung lượng)
 */
export const attachments = pgTable("attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  entityType: text("entity_type").notNull(), // logbook_entry | room | meter_reading | contract
  entityId: uuid("entity_id").notNull(),
  buildingId: uuid("building_id").notNull().references(() => buildings.id),
  fileName: text("file_name").notNull(), // tên gốc
  storagePath: text("storage_path"), // storage=disk: đường dẫn tương đối trong data/uploads
  storage: text("storage").notNull().default("disk"),
  data: bytea("data"), // storage=db
  externalUrl: text("external_url"), // storage=blob|drive
  driveFileId: text("drive_file_id"), // storage=drive
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  sortOrder: integer("sort_order").notNull().default(0), // ảnh nhỏ nhất = ảnh bìa
  caption: text("caption"),
  uploadedBy: uuid("uploaded_by").references(() => users.id),
  createdAt: now(),
}, (t) => [index("attachments_entity_idx").on(t.entityType, t.entityId)]);
