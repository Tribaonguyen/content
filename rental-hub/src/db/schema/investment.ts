/**
 * MODULE KẾ HOẠCH ĐẦU TƯ — schema (lead định nghĩa).
 * Mô hình "Thuê nhà → Cải tạo → Cho thuê lại" (và các mô hình khác về sau).
 * Toàn bộ thông số đầu vào nằm trong `inputs` (jsonb) — cấu trúc & validate do module định nghĩa (zod, có version).
 */
import { pgTable, uuid, text, timestamp, jsonb, bigint, index, uniqueIndex, date } from "drizzle-orm/pg-core";
import { buildings, investors, users } from "./core";

export const INVESTMENT_MODELS = ["master_lease", "own_build", "purchase"] as const;
export const INVESTMENT_STATUSES = ["draft", "evaluating", "approved", "rejected", "operating"] as const;

export const investmentProjects = pgTable("investment_projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  model: text("model").notNull().default("master_lease"),
  status: text("status").notNull().default("draft"),
  investorId: uuid("investor_id").references(() => investors.id), // CĐT liên quan (CĐT xem được dự án của mình)
  buildingId: uuid("building_id").references(() => buildings.id), // tòa đang vận hành (để so kế hoạch vs thực tế)
  address: text("address"),
  districtOld: text("district_old"),
  marketZone: text("market_zone"),
  scaleNote: text("scale_note"), // quy mô: số tầng, diện tích sàn...
  inputs: jsonb("inputs").$type<Record<string, unknown>>().notNull(), // thông số mô hình (schemaVersion bên trong)
  /** Kết quả tính gần nhất (cache để hiển thị danh sách nhanh): vốn, hoàn vốn, IRR, NPV, ROI... */
  summary: jsonb("summary").$type<Record<string, unknown>>(),
  note: text("note"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("investment_projects_code_uq").on(t.code)]);

/** Nhật ký chi thực tế (giải ngân) so với dự toán theo hạng mục. */
export const investmentExpenses = pgTable("investment_expenses", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => investmentProjects.id),
  category: text("category").notNull(), // khớp key hạng mục trong inputs (renovation, furniture, ...)
  description: text("description").notNull(),
  amount: bigint("amount", { mode: "number" }).notNull(),
  spentAt: date("spent_at").notNull(),
  vendor: text("vendor"),
  note: text("note"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("investment_expenses_project_idx").on(t.projectId, t.spentAt)]);
