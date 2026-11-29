/**
 * MODULE NGUỒN NHÀ NGOÀI — schema (lead định nghĩa).
 * Phòng/căn của đối tác bên ngoài (chủ nhà, chuỗi CHDV khác, môi giới) để đội sale bán hưởng hoa hồng.
 * Dữ liệu vào bằng nhập file/dán từ Google Sheet/Excel, chuẩn hóa về khuôn chung, giống `rooms` nội bộ.
 */
import { sql } from "drizzle-orm";
import {
  pgTable, uuid, text, timestamp, bigint, integer, numeric, boolean, jsonb, index, uniqueIndex, date,
} from "drizzle-orm/pg-core";
import { users } from "./core";

/** Đối tác cung cấp nguồn nhà. */
export const externalPartners = pgTable("external_partners", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  contactName: text("contact_name"),
  phone: text("phone"), // SĐT liên hệ xem phòng
  zalo: text("zalo"),
  sheetUrl: text("sheet_url"), // link Google Sheet gốc của đối tác (để nhập lại định kỳ)
  defaultCommissionText: text("default_commission_text"), // vd "40–80% tháng đầu"
  defaultCommissionPct: integer("default_commission_pct"), // % 1 tháng tiền phòng (mức thấp) dùng ước tính
  policyNote: text("policy_note"), // chính sách chung: cọc, bỏ cọc không chia, giờ xem phòng...
  note: text("note"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const LISTING_STATUSES = ["available", "soon", "rented", "inactive"] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

/** Tin phòng/căn của đối tác (1 dòng = 1 phòng sau khi tách "501, G03"). */
export const externalListings = pgTable("external_listings", {
  id: uuid("id").primaryKey().defaultRandom(),
  partnerId: uuid("partner_id").notNull().references(() => externalPartners.id),
  /** Khóa chống trùng khi nhập lại: chuẩn hóa(địa chỉ) + "#" + mã phòng. */
  dedupeKey: text("dedupe_key").notNull(),
  externalCode: text("external_code"), // mã phòng của đối tác: 501, G03...
  buildingName: text("building_name"),
  address: text("address"), // địa chỉ đầy đủ (chỉ nội bộ thấy)
  wardNew: text("ward_new"),
  wardOld: text("ward_old"),
  districtOld: text("district_old"), // Bình Thạnh, Quận 3, Gò Vấp...
  city: text("city").notNull().default("TP. Hồ Chí Minh"),
  marketZone: text("market_zone"),
  propertyType: text("property_type").notNull().default("chdv"), // như buildings.property_type
  roomType: text("room_type").notNull().default("studio"), // như rooms.room_type
  areaM2: numeric("area_m2", { precision: 8, scale: 2, mode: "number" }),
  price: bigint("price", { mode: "number" }).notNull(), // giá thuê/tháng
  priceNote: text("price_note"), // vd "HĐ 12 tháng giảm 5%"
  depositMonths: numeric("deposit_months", { precision: 4, scale: 1, mode: "number" }),
  serviceFeeNote: text("service_fee_note"), // "Điện 4.300đ/kWh, nước 100k/người..."
  status: text("status").$type<ListingStatus>().notNull().default("available"),
  availableFrom: date("available_from"), // ngày trống (null = trống sẵn)
  features: jsonb("features").$type<Record<string, string | boolean | number | null>>().notNull().default({}), // cùng key với rooms.features
  commissionText: text("commission_text"),
  commissionPct: integer("commission_pct"), // % 1 tháng tiền phòng (mức thấp) để ước tính hoa hồng
  photosUrl: text("photos_url"),
  contactNote: text("contact_note"), // người/SĐT xem phòng (nếu khác đối tác)
  note: text("note"),
  rawData: jsonb("raw_data").$type<Record<string, unknown>>(), // dòng gốc khi nhập
  lastImportId: uuid("last_import_id"),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(), // lần cuối xuất hiện trong file nhập
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("external_listings_dedupe_uq").on(t.partnerId, t.dedupeKey),
  index("external_listings_status_idx").on(t.status),
  index("external_listings_district_idx").on(t.districtOld),
  index("external_listings_price_idx").on(t.price),
]);

export const IMPORT_SOURCES = ["paste", "csv", "xlsx", "gsheet"] as const;

/** Một lần nhập dữ liệu (xem trước → xác nhận). */
export const importBatches = pgTable("import_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  partnerId: uuid("partner_id").notNull().references(() => externalPartners.id),
  sourceType: text("source_type").notNull(), // paste | csv | xlsx | gsheet
  sourceName: text("source_name"), // tên file / link / tên sheet
  status: text("status").notNull().default("preview"), // preview | committed | cancelled
  mapping: jsonb("mapping").$type<Record<string, unknown>>(), // cột → trường đã nhận diện
  totalRows: integer("total_rows").notNull().default(0),
  createdCount: integer("created_count").notNull().default(0),
  updatedCount: integer("updated_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  reviewCount: integer("review_count").notNull().default(0),
  /** Tin của đối tác KHÔNG xuất hiện trong lần nhập này → đánh dấu 'rented' (đã cho thuê) khi xác nhận nếu bật. */
  markMissingRented: boolean("mark_missing_rented").notNull().default(false),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  committedAt: timestamp("committed_at", { withTimezone: true }),
});

/** Từng dòng của lần nhập: dữ liệu gốc + kết quả chuẩn hóa + cảnh báo (hàng chờ duyệt). */
export const importRows = pgTable("import_rows", {
  id: uuid("id").primaryKey().defaultRandom(),
  batchId: uuid("batch_id").notNull().references(() => importBatches.id, { onDelete: "cascade" }),
  rowIndex: integer("row_index").notNull(),
  raw: jsonb("raw").$type<Record<string, unknown>>().notNull(),
  parsed: jsonb("parsed").$type<Record<string, unknown>>(), // các trường đã chuẩn hóa (chưa ghi vào listings)
  issues: jsonb("issues").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  action: text("action").notNull().default("create"), // create | update | skip | review
  listingId: uuid("listing_id"),
}, (t) => [index("import_rows_batch_idx").on(t.batchId)]);
