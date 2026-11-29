/** Bảng đối tác / tin phòng / lịch sử nhập (Server Component, bảng trên desktop + thẻ trên điện thoại). */
import Link from "next/link";
import { Upload } from "lucide-react";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { formatDate, formatDateTime } from "@/core/format";
import { IMPORT_SOURCE, ROOM_TYPES } from "@/core/labels";
import type { BatchListRow, ListingListRow, PartnerListRow } from "../queries";
import { BatchStatusBadge, FeatureChips, Freshness } from "./badges";
import { QuickPrice, QuickStatus } from "./ListingQuickEdit";

export function PartnersTable({ rows }: { rows: PartnerListRow[] }) {
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <THead>
            <tr>
              <TH>Đối tác</TH><TH>Liên hệ</TH><TH className="text-right">Trống</TH><TH className="text-right">Sắp trống</TH>
              <TH className="text-right">Đã thuê</TH><TH>Lần nhập / cập nhật gần nhất</TH><TH />
            </tr>
          </THead>
          <TBody>
            {rows.map((p) => (
              <TR key={p.id} className={cn(p.archivedAt && "opacity-60")}>
                <TD>
                  <Link href={`/sources/partners/${p.id}`} className="font-medium text-brand-700 hover:underline">{p.name}</Link>
                  {p.archivedAt && <Badge className="ml-2">Đã lưu trữ</Badge>}
                  {p.defaultCommissionText && <p className="text-xs text-slate-500">HH {p.defaultCommissionText}</p>}
                </TD>
                <TD className="text-sm">{[p.contactName, p.phone].filter(Boolean).join(" · ") || "—"}</TD>
                <TD className="text-right font-semibold tabular-nums text-emerald-700">{p.stats.available}</TD>
                <TD className="text-right tabular-nums text-orange-700">{p.stats.soon}</TD>
                <TD className="text-right tabular-nums text-slate-500">{p.stats.rented}</TD>
                <TD><Freshness date={p.freshness} stale={p.stale} /></TD>
                <TD className="text-right">
                  {!p.archivedAt && (
                    <Link href={`/sources/import?partnerId=${p.id}`} className={buttonClass("secondary", "sm")}><Upload className="size-4" /> Nhập</Link>
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
      <ul className="divide-y divide-slate-100 md:hidden">
        {rows.map((p) => (
          <li key={p.id} className={cn("px-4 py-3", p.archivedAt && "opacity-60")}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/sources/partners/${p.id}`} className="font-semibold text-slate-900">{p.name}</Link>
                <p className="truncate text-xs text-slate-500">{[p.contactName, p.phone].filter(Boolean).join(" · ") || "—"}</p>
              </div>
              {!p.archivedAt && <Link href={`/sources/import?partnerId=${p.id}`} className={buttonClass("secondary", "sm")}>Nhập</Link>}
            </div>
            <p className="mt-1.5 text-sm">
              <b className="text-emerald-700">{p.stats.available}</b> trống · <b className="text-orange-700">{p.stats.soon}</b> sắp trống · {p.stats.rented} đã thuê
            </p>
            <div className="mt-1 text-xs"><Freshness date={p.freshness} stale={p.stale} /></div>
          </li>
        ))}
      </ul>
    </>
  );
}

const addr = (l: ListingListRow) => l.address ?? l.buildingName ?? "—";

export function ListingsTable({ rows, showPartner = true }: { rows: ListingListRow[]; showPartner?: boolean }) {
  return (
    <>
      <div className="hidden lg:block">
        <Table>
          <THead>
            <tr>
              <TH>Mã</TH><TH>Địa chỉ</TH><TH>Loại</TH><TH className="text-right">DT</TH><TH>Giá thuê</TH><TH>Trạng thái</TH>
              <TH>Trống từ</TH>{showPartner && <TH>Đối tác</TH>}<TH>Cập nhật</TH>
            </tr>
          </THead>
          <TBody>
            {rows.map((l) => (
              <TR key={l.id} className={cn((l.status === "rented" || l.status === "inactive") && "bg-slate-50/70")}>
                <TD className="whitespace-nowrap"><Link href={`/sources/listings/${l.id}`} className="font-semibold text-brand-700 hover:underline">{l.externalCode ?? "(không mã)"}</Link></TD>
                <TD className="max-w-72">
                  <p className="truncate" title={addr(l)}>{addr(l)}</p>
                  <p className="text-xs text-slate-500">{l.districtOld ?? "—"}</p>
                </TD>
                <TD className="whitespace-nowrap">
                  {ROOM_TYPES[l.roomType] ?? l.roomType}
                  <FeatureChips features={l.features} className="mt-0.5 max-w-48" />
                </TD>
                <TD className="text-right tabular-nums">{l.areaM2 ? `${l.areaM2} m²` : "—"}</TD>
                <TD><QuickPrice listingId={l.id} price={l.price} /></TD>
                <TD><QuickStatus listingId={l.id} status={l.status} /></TD>
                <TD className="whitespace-nowrap">{l.availableFrom ? formatDate(l.availableFrom) : l.status === "available" ? "Ngay" : "—"}</TD>
                {showPartner && <TD className="max-w-40 truncate text-sm"><Link href={`/sources/partners/${l.partnerId}`} className="hover:underline">{l.partnerName}</Link></TD>}
                <TD className="whitespace-nowrap text-xs text-slate-500">{formatDate(l.updatedAt)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
      <ul className="divide-y divide-slate-100 lg:hidden">
        {rows.map((l) => (
          <li key={l.id} className="space-y-2 px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <Link href={`/sources/listings/${l.id}`} className="min-w-0">
                <p className="font-semibold text-slate-900">{l.externalCode ?? "(không mã)"} · {ROOM_TYPES[l.roomType] ?? l.roomType}{l.areaM2 ? ` · ${l.areaM2}m²` : ""}</p>
                <p className="truncate text-xs text-slate-500">{addr(l)}</p>
                {showPartner && <p className="truncate text-xs text-slate-400">{l.partnerName}</p>}
              </Link>
              <span className="shrink-0 text-xs text-slate-500">{l.availableFrom ? `Trống ${formatDate(l.availableFrom)}` : ""}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <QuickPrice listingId={l.id} price={l.price} />
              <QuickStatus listingId={l.id} status={l.status} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export function BatchesTable({ rows, showPartner = true }: { rows: BatchListRow[]; showPartner?: boolean }) {
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <THead>
            <tr>
              <TH>Thời gian</TH>{showPartner && <TH>Đối tác</TH>}<TH>Nguồn</TH><TH>Trạng thái</TH>
              <TH className="text-right">Dòng</TH><TH className="text-right">Mới</TH><TH className="text-right">Cập nhật</TH>
              <TH className="text-right">Bỏ qua</TH><TH className="text-right">Cần duyệt</TH><TH>Người nhập</TH>
            </tr>
          </THead>
          <TBody>
            {rows.map((b) => (
              <TR key={b.id}>
                <TD className="whitespace-nowrap"><Link href={`/sources/import/${b.id}`} className="text-brand-700 hover:underline">{formatDateTime(b.committedAt ?? b.createdAt)}</Link></TD>
                {showPartner && <TD className="max-w-48 truncate">{b.partnerName}</TD>}
                <TD className="max-w-56">
                  <p className="text-sm">{IMPORT_SOURCE[b.sourceType] ?? b.sourceType}</p>
                  {b.sourceName && <p className="truncate text-xs text-slate-500" title={b.sourceName}>{b.sourceName}</p>}
                </TD>
                <TD><BatchStatusBadge status={b.status} />{b.markMissingRented && <p className="mt-0.5 text-[11px] text-slate-500">+ đánh dấu vắng mặt</p>}</TD>
                <TD className="text-right tabular-nums">{b.totalRows}</TD>
                <TD className="text-right tabular-nums text-emerald-700">{b.createdCount}</TD>
                <TD className="text-right tabular-nums text-blue-700">{b.updatedCount}</TD>
                <TD className="text-right tabular-nums text-slate-500">{b.skippedCount}</TD>
                <TD className={cn("text-right tabular-nums", b.reviewCount ? "font-semibold text-amber-700" : "text-slate-400")}>{b.reviewCount}</TD>
                <TD className="text-sm">{b.createdByName ?? "—"}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
      <ul className="divide-y divide-slate-100 md:hidden">
        {rows.map((b) => (
          <li key={b.id}>
            <Link href={`/sources/import/${b.id}`} className="block px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">{showPartner ? b.partnerName : IMPORT_SOURCE[b.sourceType] ?? b.sourceType}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(b.committedAt ?? b.createdAt)} · {b.createdByName ?? "—"}</p>
                </div>
                <BatchStatusBadge status={b.status} />
              </div>
              <p className="mt-1 text-xs text-slate-600">{b.totalRows} dòng · {b.createdCount} mới · {b.updatedCount} cập nhật · {b.skippedCount} bỏ qua · {b.reviewCount} cần duyệt</p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
