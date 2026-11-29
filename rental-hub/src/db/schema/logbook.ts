/**
 * MODULE NHẬT KÝ TÒA NHÀ & PHÒNG — schema.
 * Dùng chung cho cả nhật ký thủ công (sự cố, bảo trì, kiểm tra, PCCC...) và
 * nhật ký tự động từ hệ thống (nhận phòng, trả phòng, phát hành hóa đơn...).
 */
import { pgTable, uuid, text, timestamp, bigint, boolean, index } from "drizzle-orm/pg-core";
import { buildings, rooms, users } from "./core";

export const LOG_CATEGORIES = [
  "note", "incident", "maintenance", "inspection", "safety", "cleaning",
  "move_in", "move_out", "payment", "system",
] as const;
export type LogCategory = (typeof LOG_CATEGORIES)[number];

export const LOG_SEVERITIES = ["low", "normal", "high", "critical"] as const;
export type LogSeverity = (typeof LOG_SEVERITIES)[number];

export const LOG_STATUSES = ["open", "in_progress", "resolved"] as const;
export type LogStatus = (typeof LOG_STATUSES)[number];

export const logbookEntries = pgTable("logbook_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  buildingId: uuid("building_id").notNull().references(() => buildings.id),
  roomId: uuid("room_id").references(() => rooms.id), // null = nhật ký cấp tòa nhà
  category: text("category").$type<LogCategory>().notNull(),
  title: text("title").notNull(),
  content: text("content"),
  severity: text("severity").$type<LogSeverity>().notNull().default("normal"),
  status: text("status").$type<LogStatus>(), // chỉ dùng cho incident/maintenance; null = không cần xử lý
  cost: bigint("cost", { mode: "number" }), // chi phí phát sinh (VND)
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  assignedTo: uuid("assigned_to").references(() => users.id),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolvedBy: uuid("resolved_by").references(() => users.id),
  resolutionNote: text("resolution_note"),
  refType: text("ref_type"), // liên kết đối tượng gốc: contract | invoice | payment ...
  refId: text("ref_id"),
  isSystem: boolean("is_system").notNull().default(false), // true = do hệ thống tự ghi
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("logbook_building_idx").on(t.buildingId, t.occurredAt),
  index("logbook_room_idx").on(t.roomId, t.occurredAt),
  index("logbook_status_idx").on(t.status),
  index("logbook_ref_idx").on(t.refType, t.refId), // tra cứu nhật ký theo đối tượng gốc (HĐ, hóa đơn, mốc xử lý sự cố)
]);
