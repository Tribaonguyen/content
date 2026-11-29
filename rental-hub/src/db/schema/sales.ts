/**
 * MODULE SALE PHÒNG — schema (lead định nghĩa).
 * Khách tiềm năng (lead), hoạt động, bộ sưu tập gửi khách (link công khai), lịch xem, giữ chỗ, chốt & hoa hồng.
 * "Mặt hàng" (item) là phòng nội bộ (rooms) HOẶC tin nguồn ngoài (external_listings): itemType = 'room' | 'listing'.
 */
import {
  pgTable, uuid, text, timestamp, bigint, integer, boolean, jsonb, index, uniqueIndex, date,
} from "drizzle-orm/pg-core";
import { buildings, rooms, users } from "./core";
import { contracts } from "./customers";
import { externalListings, externalPartners } from "./sources";

export const LEAD_STAGES = ["new", "contacted", "viewing", "negotiating", "won", "lost"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const leads = pgTable("leads", {
  id: uuid("id").primaryKey().defaultRandom(),
  fullName: text("full_name").notNull(),
  phone: text("phone"), // DỮ LIỆU NHẠY CẢM
  phoneNormalized: text("phone_normalized"), // chỉ chữ số, đầu 0 — dùng luật giữ khách & chống trùng
  zalo: text("zalo"),
  source: text("source"), // LEAD_SOURCES
  segment: text("segment"), // TENANT_SEGMENTS
  budgetMin: bigint("budget_min", { mode: "number" }),
  budgetMax: bigint("budget_max", { mode: "number" }),
  desiredAreas: jsonb("desired_areas").$type<string[]>().notNull().default([]), // quận cũ / khu vực thị trường
  roomTypes: jsonb("room_types").$type<string[]>().notNull().default([]),
  workplace: text("workplace"),
  moveInDate: date("move_in_date"),
  occupants: integer("occupants").notNull().default(1),
  vehicles: integer("vehicles").notNull().default(0),
  /** Tiêu chí: { mustHave: {pet:'co', window:'troi', ...}, niceToHave: {...} } — key như rooms.features */
  needs: jsonb("needs").$type<{ mustHave?: Record<string, string>; niceToHave?: Record<string, string> }>().notNull().default({}),
  stage: text("stage").$type<LeadStage>().notNull().default("new"),
  lostReason: text("lost_reason"),
  ownerId: uuid("owner_id").references(() => users.id), // sales đang giữ khách
  ownedSince: timestamp("owned_since", { withTimezone: true }),
  lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
  note: text("note"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("leads_owner_idx").on(t.ownerId),
  index("leads_stage_idx").on(t.stage),
  index("leads_phone_idx").on(t.phoneNormalized),
]);

/** Dòng thời gian chăm sóc khách. */
export const leadActivities = pgTable("lead_activities", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // note | call | zalo | share | viewing | stage | hold | deal | system
  content: text("content"),
  meta: jsonb("meta").$type<Record<string, unknown>>(),
  userId: uuid("user_id").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("lead_activities_lead_idx").on(t.leadId, t.createdAt)]);

/** Bộ sưu tập phòng gửi khách qua link công khai /s/[token]. */
export const shareCollections = pgTable("share_collections", {
  id: uuid("id").primaryKey().defaultRandom(),
  token: text("token").notNull(), // ngẫu nhiên ≥ 24 byte base64url
  leadId: uuid("lead_id").references(() => leads.id),
  title: text("title").notNull(),
  message: text("message"),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  viewCount: integer("view_count").notNull().default(0),
  lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("share_collections_token_uq").on(t.token)]);

export const shareItems = pgTable("share_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  collectionId: uuid("collection_id").notNull().references(() => shareCollections.id, { onDelete: "cascade" }),
  itemType: text("item_type").notNull(), // room | listing
  roomId: uuid("room_id").references(() => rooms.id),
  listingId: uuid("listing_id").references(() => externalListings.id),
  sortOrder: integer("sort_order").notNull().default(0),
  viewCount: integer("view_count").notNull().default(0),
});

export const VIEWING_STATUSES = ["scheduled", "done", "cancelled", "no_show"] as const;
export const VIEWING_OUTCOMES = ["interested", "considering", "rejected", "deposited"] as const;

/** Lịch dẫn khách xem phòng + phản hồi sau khi xem. */
export const viewings = pgTable("viewings", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").notNull().references(() => leads.id),
  itemType: text("item_type").notNull(), // room | listing
  roomId: uuid("room_id").references(() => rooms.id),
  listingId: uuid("listing_id").references(() => externalListings.id),
  buildingId: uuid("building_id").references(() => buildings.id), // phòng nội bộ → để lọc phạm vi
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
  salesId: uuid("sales_id").notNull().references(() => users.id),
  status: text("status").notNull().default("scheduled"),
  outcome: text("outcome"),
  rejectReasons: jsonb("reject_reasons").$type<string[]>().notNull().default([]), // REJECT_REASONS
  feedback: text("feedback"),
  requestedViaShare: boolean("requested_via_share").notNull().default(false), // khách tự đặt qua link
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("viewings_lead_idx").on(t.leadId),
  index("viewings_room_idx").on(t.roomId),
  index("viewings_listing_idx").on(t.listingId),
  index("viewings_sched_idx").on(t.scheduledAt),
]);

/** Giữ chỗ tạm (chống 2 sale cùng chốt 1 phòng). Hết hạn tự nhả: expiresAt < now() hoặc releasedAt có giá trị. */
export const roomHolds = pgTable("room_holds", {
  id: uuid("id").primaryKey().defaultRandom(),
  itemType: text("item_type").notNull(), // room | listing
  roomId: uuid("room_id").references(() => rooms.id),
  listingId: uuid("listing_id").references(() => externalListings.id),
  leadId: uuid("lead_id").references(() => leads.id),
  salesId: uuid("sales_id").notNull().references(() => users.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  releasedAt: timestamp("released_at", { withTimezone: true }),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("room_holds_room_idx").on(t.roomId),
  index("room_holds_listing_idx").on(t.listingId),
]);

export const DEAL_STATUSES = ["deposited", "signed", "cancelled"] as const;
export const COMMISSION_STATUSES = ["pending", "partial", "received", "cancelled"] as const;

/** Chốt phòng & hoa hồng (thay sheet "chốt phòng"). */
export const deals = pgTable("deals", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").notNull().references(() => leads.id),
  itemType: text("item_type").notNull(), // room | listing
  roomId: uuid("room_id").references(() => rooms.id),
  listingId: uuid("listing_id").references(() => externalListings.id),
  buildingId: uuid("building_id").references(() => buildings.id), // phòng nội bộ
  partnerId: uuid("partner_id").references(() => externalPartners.id), // nguồn ngoài
  contractId: uuid("contract_id").references(() => contracts.id), // HĐ nội bộ (nếu đã lập)
  status: text("status").notNull().default("deposited"),
  rentAmount: bigint("rent_amount", { mode: "number" }).notNull(),
  depositAmount: bigint("deposit_amount", { mode: "number" }).notNull().default(0),
  depositReceivedBy: text("deposit_received_by"), // ai đang cầm cọc (công ty / đối tác / sale)
  termMonths: integer("term_months"),
  moveInDate: date("move_in_date"),
  commissionPct: integer("commission_pct"), // % 1 tháng tiền phòng
  commissionAmount: bigint("commission_amount", { mode: "number" }).notNull().default(0), // hoa hồng dự kiến
  commissionReceived: bigint("commission_received", { mode: "number" }).notNull().default(0),
  commissionStatus: text("commission_status").notNull().default("pending"),
  salesShareAmount: bigint("sales_share_amount", { mode: "number" }).notNull().default(0), // phần sale được hưởng
  salesId: uuid("sales_id").notNull().references(() => users.id),
  closedAt: date("closed_at").notNull(),
  note: text("note"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("deals_sales_idx").on(t.salesId, t.closedAt),
  index("deals_lead_idx").on(t.leadId),
]);
