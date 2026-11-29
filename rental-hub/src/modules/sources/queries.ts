/**
 * MODULE NGUỒN NHÀ NGOÀI — truy vấn đọc (server-only). Quyền: `source.manage`.
 */
import "server-only";
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, lte, max, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema/core";
import { externalListings, externalPartners, importBatches, importRows, type ListingStatus } from "@/db/schema/sources";
import { assertCan, type SessionUser } from "@/core/auth/session";
import type { ImportAction, NormalizedRow } from "./normalize";
import { freshnessOf, isStale, isUuid, listingMatches } from "./logic";
import { readMeta } from "./service";

export type PartnerStats = { available: number; soon: number; rented: number; inactive: number; total: number };
const emptyStats = (): PartnerStats => ({ available: 0, soon: 0, rented: 0, inactive: 0, total: 0 });

async function partnerAggregates(partnerIds?: string[]) {
  const db = await getDb();
  const idFilter = (col: typeof externalListings.partnerId | typeof importBatches.partnerId) => (partnerIds ? inArray(col, partnerIds) : undefined);
  const [counts, seen, imports] = await Promise.all([
    db.select({ partnerId: externalListings.partnerId, status: externalListings.status, n: count() })
      .from(externalListings).where(idFilter(externalListings.partnerId)).groupBy(externalListings.partnerId, externalListings.status),
    db.select({ partnerId: externalListings.partnerId, lastSeenAt: max(externalListings.lastSeenAt) })
      .from(externalListings).where(idFilter(externalListings.partnerId)).groupBy(externalListings.partnerId),
    db.select({ partnerId: importBatches.partnerId, lastImportAt: max(importBatches.committedAt) })
      .from(importBatches).where(and(eq(importBatches.status, "committed"), idFilter(importBatches.partnerId))).groupBy(importBatches.partnerId),
  ]);
  const stats = new Map<string, PartnerStats>();
  for (const c of counts) {
    const s = stats.get(c.partnerId) ?? emptyStats();
    if (c.status in s) s[c.status as ListingStatus] += Number(c.n);
    s.total += Number(c.n);
    stats.set(c.partnerId, s);
  }
  const lastSeen = new Map(seen.map((r) => [r.partnerId, r.lastSeenAt ? new Date(r.lastSeenAt) : null]));
  const lastImport = new Map(imports.map((r) => [r.partnerId, r.lastImportAt ? new Date(r.lastImportAt) : null]));
  return { stats, lastSeen, lastImport };
}

export type PartnerListRow = typeof externalPartners.$inferSelect & {
  stats: PartnerStats;
  lastImportAt: Date | null;
  freshness: Date | null;
  stale: boolean;
};

/** Danh sách đối tác + số tin theo trạng thái + lần nhập gần nhất (cảnh báo > 14 ngày). */
export async function listPartners(user: SessionUser, opts: { includeArchived?: boolean } = {}): Promise<PartnerListRow[]> {
  assertCan(user, "source.manage");
  const db = await getDb();
  const partners = await db.select().from(externalPartners)
    .where(opts.includeArchived ? undefined : isNull(externalPartners.archivedAt))
    .orderBy(externalPartners.name);
  const { stats, lastSeen, lastImport } = await partnerAggregates();
  const now = new Date();
  return partners.map((p) => {
    const lastImportAt = lastImport.get(p.id) ?? null;
    const freshness = freshnessOf(lastImportAt, lastSeen.get(p.id) ?? null);
    return { ...p, stats: stats.get(p.id) ?? emptyStats(), lastImportAt, freshness, stale: !p.archivedAt && isStale(freshness, now) };
  });
}

export async function getPartner(user: SessionUser, partnerId: string): Promise<PartnerListRow | null> {
  assertCan(user, "source.manage");
  if (!isUuid(partnerId)) return null;
  const db = await getDb();
  const [p] = await db.select().from(externalPartners).where(eq(externalPartners.id, partnerId)).limit(1);
  if (!p) return null;
  const { stats, lastSeen, lastImport } = await partnerAggregates([p.id]);
  const lastImportAt = lastImport.get(p.id) ?? null;
  const freshness = freshnessOf(lastImportAt, lastSeen.get(p.id) ?? null);
  return { ...p, stats: stats.get(p.id) ?? emptyStats(), lastImportAt, freshness, stale: !p.archivedAt && isStale(freshness) };
}

export type ListingFilter = {
  partnerId?: string;
  status?: ListingStatus | "active";
  district?: string;
  priceMin?: number;
  priceMax?: number;
  q?: string;
  page?: number;
  pageSize?: number;
};

export type ListingListRow = typeof externalListings.$inferSelect & { partnerName: string; partnerArchived: boolean };

/** Tin phòng (lọc đối tác, trạng thái, quận không dấu, giá, từ khóa không dấu). */
export async function listListings(user: SessionUser, f: ListingFilter = {}) {
  assertCan(user, "source.manage");
  const db = await getDb();
  const rows = await db
    .select({ listing: externalListings, partnerName: externalPartners.name, partnerArchivedAt: externalPartners.archivedAt })
    .from(externalListings)
    .innerJoin(externalPartners, eq(externalPartners.id, externalListings.partnerId))
    .where(and(
      f.partnerId && isUuid(f.partnerId) ? eq(externalListings.partnerId, f.partnerId) : undefined,
      f.status === "active" ? inArray(externalListings.status, ["available", "soon"]) : f.status ? eq(externalListings.status, f.status) : undefined,
      f.priceMin != null ? gte(externalListings.price, f.priceMin) : undefined,
      f.priceMax != null ? lte(externalListings.price, f.priceMax) : undefined,
    ))
    .orderBy(desc(externalListings.updatedAt), externalListings.dedupeKey);
  const all: ListingListRow[] = rows
    .map((r) => ({ ...r.listing, partnerName: r.partnerName, partnerArchived: !!r.partnerArchivedAt }))
    .filter((l) => listingMatches(l, { district: f.district, q: f.q }));
  const pageSize = Math.min(200, Math.max(10, f.pageSize ?? 50));
  const pages = Math.max(1, Math.ceil(all.length / pageSize));
  const page = Math.min(pages, Math.max(1, f.page ?? 1));
  return { rows: all.slice((page - 1) * pageSize, page * pageSize), count: all.length, page, pages, pageSize };
}

/** Các quận đang có tin (cho ô lọc). */
export async function listingDistricts(user: SessionUser): Promise<string[]> {
  assertCan(user, "source.manage");
  const db = await getDb();
  const rows = await db.selectDistinct({ d: externalListings.districtOld }).from(externalListings).where(isNotNull(externalListings.districtOld));
  return rows.map((r) => r.d!).filter(Boolean).sort((a, b) => a.localeCompare(b, "vi"));
}

/** Khu vực thị trường đã dùng (gợi ý khi sửa tin). */
export async function listingZones(user: SessionUser): Promise<string[]> {
  assertCan(user, "source.manage");
  const db = await getDb();
  const rows = await db.selectDistinct({ z: externalListings.marketZone }).from(externalListings).where(isNotNull(externalListings.marketZone));
  return rows.map((r) => r.z!).filter(Boolean).sort((a, b) => a.localeCompare(b, "vi"));
}

export async function getListing(user: SessionUser, listingId: string) {
  assertCan(user, "source.manage");
  if (!isUuid(listingId)) return null;
  const db = await getDb();
  const [row] = await db.select({ listing: externalListings, partner: externalPartners })
    .from(externalListings).innerJoin(externalPartners, eq(externalPartners.id, externalListings.partnerId))
    .where(eq(externalListings.id, listingId)).limit(1);
  if (!row) return null;
  let lastBatch: { id: string; sourceType: string; sourceName: string | null; committedAt: Date | null } | null = null;
  if (row.listing.lastImportId) {
    const [b] = await db.select({ id: importBatches.id, sourceType: importBatches.sourceType, sourceName: importBatches.sourceName, committedAt: importBatches.committedAt })
      .from(importBatches).where(eq(importBatches.id, row.listing.lastImportId)).limit(1);
    lastBatch = b ?? null;
  }
  return { ...row, lastBatch };
}

export type BatchListRow = {
  id: string; partnerId: string; partnerName: string; sourceType: string; sourceName: string | null; status: string;
  totalRows: number; createdCount: number; updatedCount: number; skippedCount: number; reviewCount: number;
  markMissingRented: boolean; createdAt: Date; committedAt: Date | null; createdByName: string | null;
};

/** Lịch sử nhập (không tải lưới gốc). */
export async function listBatches(user: SessionUser, opts: { partnerId?: string; limit?: number } = {}): Promise<BatchListRow[]> {
  assertCan(user, "source.manage");
  const db = await getDb();
  return db.select({
    id: importBatches.id, partnerId: importBatches.partnerId, partnerName: externalPartners.name, sourceType: importBatches.sourceType,
    sourceName: importBatches.sourceName, status: importBatches.status, totalRows: importBatches.totalRows, createdCount: importBatches.createdCount,
    updatedCount: importBatches.updatedCount, skippedCount: importBatches.skippedCount, reviewCount: importBatches.reviewCount,
    markMissingRented: importBatches.markMissingRented, createdAt: importBatches.createdAt, committedAt: importBatches.committedAt,
    createdByName: users.name,
  })
    .from(importBatches)
    .innerJoin(externalPartners, eq(externalPartners.id, importBatches.partnerId))
    .leftJoin(users, eq(users.id, importBatches.createdBy))
    .where(opts.partnerId && isUuid(opts.partnerId) ? eq(importBatches.partnerId, opts.partnerId) : undefined)
    .orderBy(desc(importBatches.createdAt))
    .limit(Math.min(500, opts.limit ?? 100));
}

export type BatchRowView = NormalizedRow & { id: string; listingId: string | null };

/** Lần nhập + các dòng xem trước. */
export async function getBatch(user: SessionUser, batchId: string) {
  assertCan(user, "source.manage");
  if (!isUuid(batchId)) return null;
  const db = await getDb();
  const [b] = await db.select().from(importBatches).where(eq(importBatches.id, batchId)).limit(1);
  if (!b) return null;
  const [partner] = await db.select().from(externalPartners).where(eq(externalPartners.id, b.partnerId)).limit(1);
  const rows = await db.select().from(importRows).where(eq(importRows.batchId, b.id)).orderBy(importRows.rowIndex);
  const meta = readMeta(b.mapping);
  const view: BatchRowView[] = rows.map((r) => {
    const p = (r.parsed ?? {}) as Record<string, unknown> as Omit<NormalizedRow, "raw" | "issues" | "action">;
    return {
      ...p, id: r.id, raw: (r.raw ?? {}) as Record<string, string>, issues: r.issues ?? [], action: r.action as ImportAction, listingId: r.listingId,
      infos: p.infos ?? [],
    };
  });
  const [creator] = b.createdBy ? await db.select({ name: users.name }).from(users).where(eq(users.id, b.createdBy)).limit(1) : [];
  return { batch: b, partner: partner ?? null, meta, rows: view, createdByName: creator?.name ?? null, gridRows: meta.grid.length };
}

/** Số liệu cho khối "Nguồn nhà ngoài" trên trang tổng quan. */
export async function getSourcesWidget(user: SessionUser) {
  assertCan(user, "source.manage");
  const partners = await listPartners(user);
  const db = await getDb();
  const [pending] = await db.select({ n: count() }).from(importBatches).where(eq(importBatches.status, "preview"));
  let available = 0, soon = 0;
  for (const p of partners) { available += p.stats.available; soon += p.stats.soon; }
  const stale = partners.filter((p) => p.stale).sort((a, b) => +(a.freshness ?? 0) - +(b.freshness ?? 0));
  return { available, soon, partners: partners.length, stale, pendingImports: Number(pending?.n ?? 0) };
}

/** Tổng số tin đang bán (trống + sắp trống) — dùng cho tiêu đề. */
export async function countActiveListings(user: SessionUser): Promise<number> {
  assertCan(user, "source.manage");
  const db = await getDb();
  const [r] = await db.select({ n: sql<number>`count(*)` }).from(externalListings)
    .innerJoin(externalPartners, eq(externalPartners.id, externalListings.partnerId))
    .where(and(isNull(externalPartners.archivedAt), inArray(externalListings.status, ["available", "soon"])));
  return Number(r?.n ?? 0);
}
