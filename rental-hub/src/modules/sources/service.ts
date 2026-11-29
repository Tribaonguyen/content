/**
 * MODULE NGUỒN NHÀ NGOÀI — nghiệp vụ ghi (server-only). Mỗi hàm nhận (user, input), tự kiểm tra quyền
 * `source.manage` → gọi được trực tiếp trong test. Server Action (actions.ts) chỉ là lớp mỏng.
 *
 * Dữ liệu nguồn ngoài không thuộc tòa nội bộ nào (không có building_id) → không lọc phạm vi CĐT;
 * quyền duy nhất là `source.manage`.
 */
import "server-only";
import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB } from "@/db";
import { externalListings, externalPartners, importBatches, importRows, LISTING_STATUSES, type ListingStatus } from "@/db/schema/sources";
import { assertCan, type SessionUser } from "@/core/auth/session";
import { BusinessError, NotFoundError } from "@/core/errors";
import { writeAudit } from "@/core/audit";
import { parseMoney, todayISO } from "@/core/format";
import { PROPERTY_TYPES, ROOM_FEATURES, ROOM_TYPES } from "@/core/labels";
import {
  applyRowEdit, canonicalDistrict, countActions, FIELD_KEYS, finalizeRows, isFieldKey, normalizeGrid, prettyText, resolveAgainstExisting,
  type BuildingInfo, type ColumnInfo, type FieldKey, type ImportAction, type ListingDraft, type NormalizedRow, type RowEdit, type RowFlags,
} from "./normalize";
import { isUuid } from "./logic";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

export const IMPORT_SOURCE_TYPES = ["paste", "csv", "xlsx", "gsheet"] as const;
export type ImportSourceType = (typeof IMPORT_SOURCE_TYPES)[number];

// ============================================================================
// Schema dùng chung
// ============================================================================

const optText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() || undefined : v ?? undefined), z.string().max(max, `Tối đa ${max} ký tự`).optional());
const optInt = (label: string, min: number, max: number) =>
  z.preprocess(
    (v) => (v === undefined || v === null || v === "" ? undefined : typeof v === "number" ? v : Number(String(v).replace(",", "."))),
    z.number({ error: `${label} phải là số` }).int(`${label} phải là số nguyên`).min(min, `${label} tối thiểu ${min}`).max(max, `${label} tối đa ${max}`).optional(),
  );
const optUrl = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() || undefined : v ?? undefined),
  z.string().max(1000).refine((s) => /^https?:\/\/\S+$/i.test(s), "Link phải bắt đầu bằng http:// hoặc https://").optional(),
);
const money = (label: string) =>
  z.preprocess(
    (v) => (typeof v === "number" ? v : v === undefined || v === null || v === "" ? undefined : parseMoney(String(v)) ?? Number.NaN),
    z.number({ error: `Nhập ${label.toLowerCase()} hợp lệ (vd: 4.100.000 hoặc 4tr1)` }).int().min(100_000, `${label} quá thấp`).max(10_000_000_000, `${label} quá lớn`),
  );

const nul = <T,>(v: T | undefined) => (v === undefined ? null : v);

// ============================================================================
// Đối tác
// ============================================================================

export const partnerSchema = z.object({
  name: z.string({ error: "Nhập tên đối tác" }).trim().min(2, "Nhập tên đối tác").max(150, "Tối đa 150 ký tự"),
  contactName: optText(100),
  phone: optText(30),
  zalo: optText(100),
  sheetUrl: optUrl,
  defaultCommissionText: optText(100),
  defaultCommissionPct: optInt("Hoa hồng %", 0, 300),
  policyNote: optText(2000),
  note: optText(2000),
});
export type PartnerInput = z.input<typeof partnerSchema>;

function partnerValues(p: z.output<typeof partnerSchema>) {
  return {
    name: p.name,
    contactName: nul(p.contactName), phone: nul(p.phone), zalo: nul(p.zalo), sheetUrl: nul(p.sheetUrl),
    defaultCommissionText: nul(p.defaultCommissionText), defaultCommissionPct: nul(p.defaultCommissionPct),
    policyNote: nul(p.policyNote), note: nul(p.note),
  };
}

export async function loadPartner(partnerId: string, opts: { activeOnly?: boolean } = {}) {
  if (!isUuid(partnerId)) throw new NotFoundError("Không tìm thấy đối tác.");
  const db = await getDb();
  const [p] = await db.select().from(externalPartners).where(eq(externalPartners.id, partnerId)).limit(1);
  if (!p) throw new NotFoundError("Không tìm thấy đối tác.");
  if (opts.activeOnly && p.archivedAt) throw new BusinessError("Đối tác đã lưu trữ — khôi phục trước khi nhập dữ liệu.");
  return p;
}

export async function createPartner(user: SessionUser, input: PartnerInput): Promise<string> {
  assertCan(user, "source.manage");
  const p = partnerSchema.parse(input);
  const db = await getDb();
  const [row] = await db.insert(externalPartners).values({ ...partnerValues(p), createdBy: user.id }).returning({ id: externalPartners.id });
  await writeAudit({ userId: user.id, action: "source.partner.create", entityType: "external_partner", entityId: row.id, data: { name: p.name, defaultCommissionPct: p.defaultCommissionPct ?? null } });
  return row.id;
}

export async function updatePartner(user: SessionUser, partnerId: string, input: PartnerInput): Promise<void> {
  assertCan(user, "source.manage");
  const before = await loadPartner(partnerId);
  const p = partnerSchema.parse(input);
  const db = await getDb();
  await db.update(externalPartners).set(partnerValues(p)).where(eq(externalPartners.id, partnerId));
  await writeAudit({
    userId: user.id, action: "source.partner.update", entityType: "external_partner", entityId: partnerId,
    data: { name: p.name, commission: { before: before.defaultCommissionPct, after: p.defaultCommissionPct ?? null } },
  });
}

/** Lưu trữ / khôi phục đối tác (không xóa). Tin của đối tác lưu trữ không còn hiện trong kho bán. */
export async function setPartnerArchived(user: SessionUser, partnerId: string, archived: boolean): Promise<void> {
  assertCan(user, "source.manage");
  await loadPartner(partnerId);
  const db = await getDb();
  await db.update(externalPartners).set({ archivedAt: archived ? new Date() : null }).where(eq(externalPartners.id, partnerId));
  await writeAudit({ userId: user.id, action: archived ? "source.partner.archive" : "source.partner.restore", entityType: "external_partner", entityId: partnerId });
}

/** Ghi nhớ link Google Sheet gốc cho đối tác (lần nhập bằng link đầu tiên). */
export async function rememberPartnerSheetUrl(user: SessionUser, partnerId: string, url: string): Promise<void> {
  assertCan(user, "source.manage");
  const p = await loadPartner(partnerId);
  if (p.sheetUrl || !/^https:\/\/docs\.google\.com\//.test(url)) return;
  const db = await getDb();
  await db.update(externalPartners).set({ sheetUrl: url.slice(0, 1000) }).where(eq(externalPartners.id, partnerId));
}

// ============================================================================
// Lần nhập: tạo (xem trước) → phân tích lại / sửa tay → xác nhận
// ============================================================================

/** Lưu trong import_batches.mapping: lưới gốc (để phân tích lại) + mapping + tùy chọn + sửa tay. */
export type BatchMeta = {
  v: 1;
  importDate: string;
  grid: string[][];
  headerRow: number;
  headerOverride: number | null;
  overrides: Record<string, FieldKey | null>;
  options: { includeRented: boolean; defaultRoomType: string | null };
  columns: ColumnInfo[];
  building: Pick<BuildingInfo, "title" | "addressRaw" | "contact" | "mapUrl" | "propertyType">;
  edits: Record<string, RowEdit>;
  sheetName: string | null;
};

export function readMeta(mapping: unknown): BatchMeta {
  const m = (mapping ?? {}) as Partial<BatchMeta>;
  return {
    v: 1,
    importDate: typeof m.importDate === "string" ? m.importDate : todayISO(),
    grid: Array.isArray(m.grid) ? m.grid : [],
    headerRow: typeof m.headerRow === "number" ? m.headerRow : -1,
    headerOverride: typeof m.headerOverride === "number" ? m.headerOverride : null,
    overrides: m.overrides && typeof m.overrides === "object" ? m.overrides : {},
    options: { includeRented: !!m.options?.includeRented, defaultRoomType: m.options?.defaultRoomType ?? null },
    columns: Array.isArray(m.columns) ? m.columns : [],
    building: m.building ?? { title: null, addressRaw: null, contact: null, mapUrl: null, propertyType: null },
    edits: m.edits && typeof m.edits === "object" ? m.edits : {},
    sheetName: m.sheetName ?? null,
  };
}

const overridesToMapping = (o: Record<string, FieldKey | null>): Record<number, FieldKey | null> =>
  Object.fromEntries(Object.entries(o).filter(([k, v]) => /^\d+$/.test(k) && (v === null || isFieldKey(v))).map(([k, v]) => [Number(k), v]));

type StoredParsed = { key: string; sourceRow: number; part: number; listing: ListingDraft; dedupeKey: string; flags: RowFlags; infos: string[]; edit?: RowEdit };

function rowValues(batchId: string, row: NormalizedRow, index: number) {
  const parsed: StoredParsed = { key: row.key, sourceRow: row.sourceRow, part: row.part, listing: row.listing, dedupeKey: row.dedupeKey, flags: row.flags, infos: row.infos, ...(row.edit ? { edit: row.edit } : {}) };
  return { batchId, rowIndex: index, raw: row.raw, parsed: parsed as unknown as Record<string, unknown>, issues: row.issues, action: row.action, listingId: row.listingId ?? null };
}

function rowFromDb(r: typeof importRows.$inferSelect): NormalizedRow & { id: string } {
  const p = (r.parsed ?? {}) as unknown as StoredParsed;
  return {
    id: r.id, key: p.key, sourceRow: p.sourceRow, part: p.part, raw: (r.raw ?? {}) as Record<string, string>, listing: p.listing,
    dedupeKey: p.dedupeKey, flags: p.flags, issues: r.issues ?? [], infos: p.infos ?? [], action: r.action as ImportAction,
    edit: p.edit, listingId: r.listingId,
  };
}

async function existingKeys(db: DB | Tx, partnerId: string) {
  const rows = await db.select({ id: externalListings.id, key: externalListings.dedupeKey, status: externalListings.status })
    .from(externalListings).where(eq(externalListings.partnerId, partnerId));
  return new Map(rows.map((r) => [r.key, { id: r.id, status: r.status }]));
}

async function insertRows(tx: Tx, batchId: string, rows: NormalizedRow[]) {
  const values = rows.map((r, i) => rowValues(batchId, r, i));
  for (let i = 0; i < values.length; i += 300) await tx.insert(importRows).values(values.slice(i, i + 300));
}

function batchCounts(rows: { action: ImportAction }[]) {
  const s = countActions(rows);
  return { totalRows: s.total, createdCount: s.create, updatedCount: s.update, skippedCount: s.skip, reviewCount: s.review };
}

function analyze(meta: BatchMeta, existing: Map<string, { id: string; status: string }>) {
  const res = normalizeGrid(meta.grid, {
    importDate: meta.importDate,
    headerRow: meta.headerOverride,
    mapping: overridesToMapping(meta.overrides),
    includeRented: meta.options.includeRented,
    defaultRoomType: meta.options.defaultRoomType,
    edits: meta.edits,
  });
  resolveAgainstExisting(res.rows, existing);
  const b = res.building;
  return {
    res,
    meta: { ...meta, headerRow: res.headerRow, columns: res.columns, building: { title: b.title, addressRaw: b.addressRaw, contact: b.contact, mapUrl: b.mapUrl, propertyType: b.propertyType } },
  };
}

const roomTypeOpt = z.preprocess((v) => (v === "" || v === null ? undefined : v), z.string().refine((s) => s in ROOM_TYPES, "Loại phòng không hợp lệ").optional());

export const createImportSchema = z.object({
  partnerId: z.string({ error: "Chọn đối tác" }).refine(isUuid, "Chọn đối tác"),
  sourceType: z.enum(IMPORT_SOURCE_TYPES),
  sourceName: optText(300),
  sheetName: optText(200),
  grid: z.array(z.array(z.string())).min(1, "Không có dữ liệu").max(5_000, "File quá lớn (tối đa 5.000 dòng) — hãy tách nhiều lần nhập"),
  includeRented: z.boolean().optional(),
  markMissingRented: z.boolean().optional(),
  defaultRoomType: roomTypeOpt,
  importDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type CreateImportInput = z.input<typeof createImportSchema>;

/** Tạo lần nhập ở trạng thái XEM TRƯỚC (chưa ghi vào external_listings). */
export async function createImportBatch(user: SessionUser, input: CreateImportInput): Promise<{ batchId: string; stats: ReturnType<typeof countActions> }> {
  assertCan(user, "source.manage");
  const inp = createImportSchema.parse(input);
  await loadPartner(inp.partnerId, { activeOnly: true });
  if (!inp.grid.some((r) => r.some((c) => c.trim()))) throw new BusinessError("Không có dữ liệu — hãy dán hoặc chọn file có nội dung.");
  const db = await getDb();
  const existing = await existingKeys(db, inp.partnerId);
  const { res, meta } = analyze({
    v: 1, importDate: inp.importDate ?? todayISO(), grid: inp.grid, headerRow: -1, headerOverride: null, overrides: {},
    options: { includeRented: !!inp.includeRented, defaultRoomType: inp.defaultRoomType ?? null }, columns: [],
    building: { title: null, addressRaw: null, contact: null, mapUrl: null, propertyType: null }, edits: {}, sheetName: inp.sheetName ?? null,
  }, existing);
  if (!res.rows.length) {
    throw new BusinessError("Không tìm thấy dòng phòng nào (cần ít nhất cột giá hoặc mã phòng). Kiểm tra lại dữ liệu hoặc dòng tiêu đề.");
  }
  const batchId = await db.transaction(async (tx) => {
    const [b] = await tx.insert(importBatches).values({
      partnerId: inp.partnerId, sourceType: inp.sourceType, sourceName: inp.sourceName ?? null, status: "preview",
      mapping: meta as unknown as Record<string, unknown>, markMissingRented: !!inp.markMissingRented, createdBy: user.id,
      ...batchCounts(res.rows),
    }).returning({ id: importBatches.id });
    await insertRows(tx, b.id, res.rows);
    return b.id;
  });
  return { batchId, stats: countActions(res.rows) };
}

async function loadPreviewBatch(batchId: string) {
  if (!isUuid(batchId)) throw new NotFoundError("Không tìm thấy lần nhập.");
  const db = await getDb();
  const [b] = await db.select().from(importBatches).where(eq(importBatches.id, batchId)).limit(1);
  if (!b) throw new NotFoundError("Không tìm thấy lần nhập.");
  if (b.status !== "preview") throw new BusinessError(b.status === "committed" ? "Lần nhập này đã được xác nhận." : "Lần nhập này đã bị hủy.");
  return b;
}

export const reanalyzeSchema = z.object({
  headerRow: z.number().int().min(-1).max(200).nullable().optional(),
  mapping: z.record(z.string().regex(/^\d+$/), z.union([z.enum(FIELD_KEYS), z.null()])).optional(),
  includeRented: z.boolean().optional(),
  markMissingRented: z.boolean().optional(),
  defaultRoomType: z.union([roomTypeOpt, z.null()]),
  resetEdits: z.boolean().optional(),
}).partial();
export type ReanalyzeInput = z.input<typeof reanalyzeSchema>;

/** Đổi mapping cột / dòng header / tùy chọn → phân tích lại từ lưới gốc (giữ các sửa tay theo dòng). */
export async function reanalyzeImportBatch(user: SessionUser, batchId: string, input: ReanalyzeInput) {
  assertCan(user, "source.manage");
  const inp = reanalyzeSchema.parse(input);
  const b = await loadPreviewBatch(batchId);
  const old = readMeta(b.mapping);
  const headerOverride = inp.headerRow !== undefined ? inp.headerRow : old.headerOverride;
  let overrides = old.overrides;
  if (headerOverride !== old.headerOverride) overrides = {}; // đổi dòng header → dò lại mapping từ đầu
  else if (inp.mapping !== undefined) {
    // Chỉ lưu cột khác với kết quả tự nhận diện
    const autoCols = normalizeGrid(old.grid, { importDate: old.importDate, headerRow: headerOverride }).columns;
    overrides = {};
    for (const [k, v] of Object.entries(inp.mapping)) {
      const autoField = autoCols[Number(k)]?.field ?? null;
      if (autoCols[Number(k)] && v !== autoField) overrides[k] = v as FieldKey | null;
    }
  }
  const next: BatchMeta = {
    ...old,
    headerOverride,
    overrides,
    options: {
      includeRented: inp.includeRented ?? old.options.includeRented,
      defaultRoomType: inp.defaultRoomType !== undefined ? inp.defaultRoomType ?? null : old.options.defaultRoomType,
    },
    edits: inp.resetEdits ? {} : old.edits,
  };
  const db = await getDb();
  const existing = await existingKeys(db, b.partnerId);
  const { res, meta } = analyze(next, existing);
  await db.transaction(async (tx) => {
    // import_rows là bảng TẠM của bước xem trước (chưa phải dữ liệu nghiệp vụ) → thay toàn bộ khi phân tích lại
    await tx.delete(importRows).where(eq(importRows.batchId, b.id));
    await insertRows(tx, b.id, res.rows);
    await tx.update(importBatches).set({
      mapping: meta as unknown as Record<string, unknown>,
      markMissingRented: inp.markMissingRented ?? b.markMissingRented,
      ...batchCounts(res.rows),
    }).where(eq(importBatches.id, b.id));
  });
  return countActions(res.rows);
}

export const rowEditSchema = z.object({
  price: z.preprocess((v) => (v === "" || v === undefined ? undefined : v === null ? null : typeof v === "number" ? v : parseMoney(String(v)) ?? Number.NaN),
    z.number({ error: "Giá không hợp lệ (vd 4tr1, 4.100.000)" }).int().min(100_000, "Giá quá thấp").max(10_000_000_000).nullable().optional()),
  roomType: roomTypeOpt,
  districtOld: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().max(100).nullable().optional()),
  externalCode: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().max(30).nullable().optional()),
  action: z.enum(["auto", "import", "skip"]).optional(),
});
export type RowEditInput = z.input<typeof rowEditSchema>;

/** Sửa nhanh 1 dòng xem trước (giá/loại/quận/mã/hành động) → tính lại cảnh báo, trùng mã, hành động. */
export async function updateImportRow(user: SessionUser, rowId: string, input: RowEditInput) {
  assertCan(user, "source.manage");
  if (!isUuid(rowId)) throw new NotFoundError("Không tìm thấy dòng.");
  const db = await getDb();
  const [target] = await db.select().from(importRows).where(eq(importRows.id, rowId)).limit(1);
  if (!target) throw new NotFoundError("Không tìm thấy dòng.");
  const b = await loadPreviewBatch(target.batchId);
  const raw = rowEditSchema.parse(input);
  const edit: RowEdit = {};
  if (raw.price !== undefined) edit.price = raw.price;
  if (raw.roomType) edit.roomType = raw.roomType;
  if (raw.districtOld !== undefined) edit.districtOld = raw.districtOld || null;
  if (raw.externalCode !== undefined) edit.externalCode = raw.externalCode || null;
  if (raw.action) edit.action = raw.action;
  const meta = readMeta(b.mapping);
  const dbRows = await db.select().from(importRows).where(eq(importRows.batchId, b.id)).orderBy(asc(importRows.rowIndex));
  const rows = dbRows.map(rowFromDb);
  const before = new Map(rows.map((r) => [r.id, JSON.stringify([r.action, r.issues, r.listing, r.dedupeKey, r.listingId, r.edit])]));
  const row = rows.find((r) => r.id === rowId)!;
  applyRowEdit(row, edit);
  finalizeRows(rows, { includeRented: meta.options.includeRented });
  resolveAgainstExisting(rows, await existingKeys(db, b.partnerId));
  meta.edits = { ...meta.edits, [row.key]: row.edit ?? edit };
  await db.transaction(async (tx) => {
    for (const r of rows) {
      if (before.get(r.id) === JSON.stringify([r.action, r.issues, r.listing, r.dedupeKey, r.listingId, r.edit])) continue;
      const v = rowValues(b.id, r, 0);
      await tx.update(importRows).set({ parsed: v.parsed, issues: v.issues, action: v.action, listingId: v.listingId }).where(eq(importRows.id, r.id));
    }
    await tx.update(importBatches).set({ mapping: meta as unknown as Record<string, unknown>, ...batchCounts(rows) }).where(eq(importBatches.id, b.id));
  });
  return { action: row.action, issues: row.issues };
}

export type CommitReport = { created: number; updated: number; skipped: number; review: number; markedRented: number };

/**
 * XÁC NHẬN lần nhập (1 transaction): upsert external_listings theo (partnerId, dedupeKey), cập nhật lastSeenAt /
 * lastImportId / rawData, đánh dấu tin vắng mặt = "Đã cho thuê" nếu bật, cập nhật số đếm, ghi audit.
 * Chạy lại cùng file → cập nhật, không nhân đôi (khóa unique partner_id + dedupe_key).
 */
export async function commitImportBatch(user: SessionUser, batchId: string): Promise<CommitReport> {
  assertCan(user, "source.manage");
  if (!isUuid(batchId)) throw new NotFoundError("Không tìm thấy lần nhập.");
  const db = await getDb();
  return db.transaction(async (tx) => {
    const now = new Date();
    // Khóa lần nhập: chỉ 1 lần xác nhận thắng
    const [b] = await tx.update(importBatches).set({ status: "committed", committedAt: now })
      .where(and(eq(importBatches.id, batchId), eq(importBatches.status, "preview"))).returning();
    if (!b) {
      const [exists] = await tx.select({ status: importBatches.status }).from(importBatches).where(eq(importBatches.id, batchId)).limit(1);
      if (!exists) throw new NotFoundError("Không tìm thấy lần nhập.");
      throw new BusinessError(exists.status === "committed" ? "Lần nhập này đã được xác nhận trước đó." : "Lần nhập này đã bị hủy.");
    }
    const [partner] = await tx.select().from(externalPartners).where(eq(externalPartners.id, b.partnerId)).limit(1);
    if (!partner || partner.archivedAt) throw new BusinessError("Đối tác đã lưu trữ — không thể nhập.");

    const rows = (await tx.select().from(importRows).where(eq(importRows.batchId, b.id)).orderBy(asc(importRows.rowIndex))).map(rowFromDb);
    const existingRows = await tx.select().from(externalListings).where(eq(externalListings.partnerId, b.partnerId));
    const existing = new Map(existingRows.map((l) => [l.dedupeKey, l]));
    const report: CommitReport = { created: 0, updated: 0, skipped: 0, review: 0, markedRented: 0 };

    for (const r of rows) {
      const l = r.listing;
      let finalAction: ImportAction = r.action;
      let listingId: string | null = null;
      if (r.action === "create" || r.action === "update") {
        const ex = existing.get(r.dedupeKey);
        if (!ex && l.price === null) finalAction = "review";
        else if (ex) {
          const coalesce = <T,>(v: T | null, old: T | null) => (v === null || v === undefined ? old : v);
          await tx.update(externalListings).set({
            externalCode: coalesce(l.externalCode, ex.externalCode),
            buildingName: coalesce(l.buildingName, ex.buildingName),
            address: coalesce(l.address, ex.address),
            wardNew: coalesce(l.wardNew, ex.wardNew),
            wardOld: coalesce(l.wardOld, ex.wardOld),
            districtOld: coalesce(l.districtOld, ex.districtOld),
            propertyType: l.propertyType,
            roomType: r.flags.roomTypeKnown || r.edit?.roomType ? l.roomType : ex.roomType,
            areaM2: coalesce(l.areaM2, ex.areaM2),
            price: l.price ?? ex.price,
            priceNote: coalesce(l.priceNote, ex.priceNote),
            depositMonths: coalesce(l.depositMonths, ex.depositMonths),
            serviceFeeNote: coalesce(l.serviceFeeNote, ex.serviceFeeNote),
            status: l.status,
            availableFrom: l.availableFrom,
            features: { ...(ex.features ?? {}), ...l.features },
            commissionText: coalesce(l.commissionText, ex.commissionText),
            commissionPct: coalesce(l.commissionPct, ex.commissionPct),
            photosUrl: coalesce(l.photosUrl, ex.photosUrl),
            contactNote: coalesce(l.contactNote, ex.contactNote),
            note: coalesce(l.note, ex.note),
            rawData: r.raw,
            lastImportId: b.id,
            lastSeenAt: now,
            updatedAt: now,
          }).where(eq(externalListings.id, ex.id));
          listingId = ex.id;
          finalAction = "update";
        } else {
          const [ins] = await tx.insert(externalListings).values({
            partnerId: b.partnerId, dedupeKey: r.dedupeKey, externalCode: l.externalCode, buildingName: l.buildingName, address: l.address,
            wardNew: l.wardNew, wardOld: l.wardOld, districtOld: l.districtOld, propertyType: l.propertyType, roomType: l.roomType,
            areaM2: l.areaM2, price: l.price!, priceNote: l.priceNote, depositMonths: l.depositMonths, serviceFeeNote: l.serviceFeeNote,
            status: l.status, availableFrom: l.availableFrom, features: l.features, commissionText: l.commissionText,
            commissionPct: l.commissionPct, photosUrl: l.photosUrl, contactNote: l.contactNote, note: l.note, rawData: r.raw,
            lastImportId: b.id, lastSeenAt: now, createdBy: user.id, updatedAt: now,
          }).returning();
          existing.set(r.dedupeKey, ins);
          listingId = ins.id;
          finalAction = "create";
        }
      }
      if (finalAction === "create") report.created++;
      else if (finalAction === "update") report.updated++;
      else if (finalAction === "skip") report.skipped++;
      else report.review++;
      if (finalAction !== r.action || listingId !== r.listingId) {
        await tx.update(importRows).set({ action: finalAction, listingId }).where(eq(importRows.id, r.id));
      }
    }

    // Tin cũ không còn trong file → Đã cho thuê
    const seen = [...new Set(rows.map((r) => r.dedupeKey))];
    if (b.markMissingRented && seen.length) {
      const marked = await tx.update(externalListings).set({ status: "rented", updatedAt: now })
        .where(and(
          eq(externalListings.partnerId, b.partnerId),
          inArray(externalListings.status, ["available", "soon"]),
          notInArray(externalListings.dedupeKey, seen),
        )).returning({ id: externalListings.id });
      report.markedRented = marked.length;
    }

    await tx.update(importBatches).set({
      totalRows: rows.length, createdCount: report.created, updatedCount: report.updated, skippedCount: report.skipped, reviewCount: report.review,
    }).where(eq(importBatches.id, b.id));
    await writeAudit({
      userId: user.id, action: "source.import.commit", entityType: "import_batch", entityId: b.id,
      data: { partnerId: b.partnerId, partnerName: partner.name, sourceType: b.sourceType, sourceName: b.sourceName, ...report },
    }, tx);
    return report;
  });
}

/** Hủy lần nhập đang xem trước (giữ lại để tra cứu, không ghi gì vào tin). */
export async function cancelImportBatch(user: SessionUser, batchId: string): Promise<void> {
  assertCan(user, "source.manage");
  const b = await loadPreviewBatch(batchId);
  const db = await getDb();
  await db.update(importBatches).set({ status: "cancelled" }).where(and(eq(importBatches.id, b.id), eq(importBatches.status, "preview")));
}

// ============================================================================
// Tin phòng
// ============================================================================

async function loadListing(listingId: string) {
  if (!isUuid(listingId)) throw new NotFoundError("Không tìm thấy tin phòng.");
  const db = await getDb();
  const [l] = await db.select().from(externalListings).where(eq(externalListings.id, listingId)).limit(1);
  if (!l) throw new NotFoundError("Không tìm thấy tin phòng.");
  return l;
}

const statusSchema = z.enum(LISTING_STATUSES, { error: "Trạng thái không hợp lệ" });
const isoDate = z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ").refine((d) => !Number.isNaN(Date.parse(d)), "Ngày không hợp lệ").optional());

const FEATURE_KEYS = Object.keys(ROOM_FEATURES) as (keyof typeof ROOM_FEATURES)[];

export const listingSchema = z.object({
  externalCode: optText(30),
  buildingName: optText(200),
  address: optText(300),
  wardNew: optText(100),
  wardOld: optText(100),
  districtOld: optText(100),
  marketZone: optText(100),
  propertyType: z.string().refine((s) => s in PROPERTY_TYPES, "Loại hình không hợp lệ"),
  roomType: z.string().refine((s) => s in ROOM_TYPES, "Loại phòng không hợp lệ"),
  areaM2: z.preprocess((v) => (v === "" || v === undefined || v === null ? undefined : Number(String(v).replace(",", "."))),
    z.number({ error: "Diện tích phải là số" }).min(1, "Diện tích quá nhỏ").max(100_000).optional()),
  price: money("Giá thuê"),
  priceNote: optText(500),
  depositMonths: z.preprocess((v) => (v === "" || v === undefined || v === null ? undefined : Number(String(v).replace(",", "."))),
    z.number({ error: "Số tháng cọc phải là số" }).min(0).max(24).optional()),
  serviceFeeNote: optText(1000),
  status: z.string({ error: "Chọn trạng thái" }).pipe(statusSchema),
  availableFrom: isoDate,
  commissionText: optText(100),
  commissionPct: optInt("Hoa hồng %", 0, 300),
  photosUrl: optUrl,
  contactNote: optText(300),
  note: optText(2000),
  features: z.record(z.string(), z.string()).optional(),
});
export type ListingInput = z.input<typeof listingSchema>;

/** Sửa đầy đủ 1 tin (khóa chống trùng giữ nguyên để lần nhập sau vẫn khớp). */
export async function updateListing(user: SessionUser, listingId: string, input: ListingInput): Promise<void> {
  assertCan(user, "source.manage");
  const before = await loadListing(listingId);
  const v = listingSchema.parse(input);
  const features: Record<string, string> = {};
  for (const k of FEATURE_KEYS) {
    const val = v.features?.[k];
    if (val && val in ROOM_FEATURES[k].options) features[k] = val;
  }
  const district = v.districtOld ? canonicalDistrict(v.districtOld) ?? prettyText(v.districtOld) : null;
  const db = await getDb();
  await db.update(externalListings).set({
    externalCode: nul(v.externalCode), buildingName: nul(v.buildingName), address: nul(v.address), wardNew: nul(v.wardNew),
    wardOld: nul(v.wardOld), districtOld: district, marketZone: nul(v.marketZone), propertyType: v.propertyType, roomType: v.roomType,
    areaM2: nul(v.areaM2), price: v.price, priceNote: nul(v.priceNote), depositMonths: nul(v.depositMonths), serviceFeeNote: nul(v.serviceFeeNote),
    status: v.status, availableFrom: v.status === "soon" ? nul(v.availableFrom) : v.status === "available" ? null : nul(v.availableFrom),
    features, commissionText: nul(v.commissionText), commissionPct: nul(v.commissionPct), photosUrl: nul(v.photosUrl),
    contactNote: nul(v.contactNote), note: nul(v.note), updatedAt: new Date(),
  }).where(eq(externalListings.id, listingId));
  await writeAudit({
    userId: user.id, action: "source.listing.update", entityType: "external_listing", entityId: listingId,
    data: { price: { before: before.price, after: v.price }, status: { before: before.status, after: v.status }, commissionPct: { before: before.commissionPct, after: v.commissionPct ?? null } },
  });
}

/** Đổi trạng thái nhanh (Trống / Sắp trống / Đã cho thuê / Ngừng bán). */
export async function setListingStatus(user: SessionUser, listingId: string, status: ListingStatus | string, availableFrom?: string | null): Promise<void> {
  assertCan(user, "source.manage");
  const before = await loadListing(listingId);
  const s = statusSchema.parse(status);
  const from = s === "soon" ? (availableFrom && /^\d{4}-\d{2}-\d{2}$/.test(availableFrom) ? availableFrom : before.availableFrom) : s === "available" ? null : before.availableFrom;
  const db = await getDb();
  await db.update(externalListings).set({ status: s, availableFrom: from, updatedAt: new Date() }).where(eq(externalListings.id, listingId));
  await writeAudit({ userId: user.id, action: "source.listing.status", entityType: "external_listing", entityId: listingId, data: { before: before.status, after: s } });
}

/** Đổi giá nhanh ("4tr1", "4.100.000"). */
export async function setListingPrice(user: SessionUser, listingId: string, price: string | number): Promise<number> {
  assertCan(user, "source.manage");
  const before = await loadListing(listingId);
  const p = money("Giá thuê").parse(price);
  const db = await getDb();
  await db.update(externalListings).set({ price: p, updatedAt: new Date() }).where(eq(externalListings.id, listingId));
  await writeAudit({ userId: user.id, action: "source.listing.price", entityType: "external_listing", entityId: listingId, data: { before: before.price, after: p } });
  return p;
}
