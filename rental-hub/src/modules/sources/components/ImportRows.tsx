/** Danh sách dòng xem trước của 1 lần nhập (Server Component; ô sửa nhanh là client). */
import Link from "next/link";
import { AlertTriangle, Info } from "lucide-react";
import { formatDate, formatVND } from "@/core/format";
import { LISTING_STATUS, ROOM_TYPES } from "@/core/labels";
import { cn } from "@/components/ui/cn";
import type { BatchRowView } from "../queries";
import { FeatureChips, ImportActionBadge } from "./badges";
import { RowEditForm } from "./BatchForms";

function Fact({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="text-[11px] uppercase tracking-wide text-slate-400">{label}</p>
      <div className="truncate text-sm text-slate-800">{value ?? "—"}</div>
    </div>
  );
}

export function ImportRowCard({ row, editable }: { row: BatchRowView; editable: boolean }) {
  const l = row.listing;
  const st = LISTING_STATUS[l.status];
  const rawEntries = Object.entries(row.raw).filter(([k]) => k !== "_dong");
  return (
    <li className={cn("px-4 py-3", row.action === "review" && "bg-amber-50/50", row.action === "skip" && "bg-slate-50/70")}>
      <div className="flex flex-wrap items-center gap-2">
        <ImportActionBadge action={row.action} />
        <span className="text-xs text-slate-500">Dòng {row.sourceRow}{row.part > 0 ? ` · phòng thứ ${row.part + 1}` : ""}</span>
        <span className="font-semibold text-slate-900">{l.externalCode ?? <i className="font-normal text-slate-400">(không mã)</i>}</span>
        {row.listingId && (
          <Link href={`/sources/listings/${row.listingId}`} className="text-xs text-brand-700 hover:underline">{row.action === "update" ? "tin đã có" : "xem tin"} →</Link>
        )}
        {row.edit && Object.keys(row.edit).length > 0 && <span className="text-[11px] text-brand-700">đã sửa tay</span>}
      </div>

      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4 lg:grid-cols-6">
        <Fact label="Địa chỉ" value={<span title={l.address ?? ""}>{l.address ?? l.buildingName ?? <span className="text-red-600">Thiếu</span>}</span>} className="col-span-2" />
        <Fact label="Quận" value={l.districtOld ?? <span className="text-red-600">?</span>} />
        <Fact label="Giá" value={l.price !== null ? <b className="tabular-nums">{formatVND(l.price)}</b> : <span className="text-red-600">{row.flags.priceRaw ? `"${row.flags.priceRaw}"` : "Thiếu"}</span>} />
        <Fact label="Loại · DT" value={<>{ROOM_TYPES[l.roomType] ?? l.roomType}{!row.flags.roomTypeKnown && <span className="text-amber-700"> (?)</span>}{l.areaM2 ? ` · ${l.areaM2}m²` : ""}</>} />
        <Fact label="Tình trạng" value={<>{st?.label ?? l.status}{l.availableFrom ? ` · ${formatDate(l.availableFrom)}` : ""}</>} />
        {(l.commissionText || l.depositMonths !== null) && (
          <Fact label="Hoa hồng · Cọc" value={[l.commissionText ? `HH ${l.commissionText}` : null, l.depositMonths !== null ? `cọc ${l.depositMonths} th` : null].filter(Boolean).join(" · ")} />
        )}
        {l.contactNote && <Fact label="Liên hệ xem" value={l.contactNote} />}
        {l.priceNote && <Fact label="Ghi chú giá" value={<span title={l.priceNote}>{l.priceNote}</span>} className="col-span-2" />}
        {l.serviceFeeNote && <Fact label="Phí dịch vụ" value={<span title={l.serviceFeeNote}>{l.serviceFeeNote}</span>} className="col-span-2" />}
        {l.note && <Fact label="Ghi chú" value={<span title={l.note}>{l.note}</span>} className="col-span-2" />}
      </div>
      <FeatureChips features={l.features} className="mt-2" />

      {(row.issues.length > 0 || row.infos.length > 0) && (
        <ul className="mt-2 space-y-0.5 text-xs">
          {row.issues.map((i) => <li key={i} className="flex items-start gap-1 text-amber-800"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {i}</li>)}
          {row.infos.map((i) => <li key={i} className="flex items-start gap-1 text-slate-500"><Info className="mt-0.5 size-3.5 shrink-0" /> {i}</li>)}
        </ul>
      )}

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        <details className="group min-w-0 max-w-full">
          <summary className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-800">Dữ liệu gốc</summary>
          <dl className="mt-1 grid max-w-3xl grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 rounded-md bg-slate-50 p-2 text-xs">
            {rawEntries.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-slate-400">{k}</dt>
                <dd className="whitespace-pre-line break-words text-slate-700">{v}</dd>
              </div>
            ))}
          </dl>
        </details>
        {editable && (
          <details className="w-full sm:w-auto sm:min-w-[36rem]">
            <summary className="cursor-pointer text-xs font-medium text-brand-700 hover:text-brand-800">Sửa nhanh</summary>
            <div className="mt-2 rounded-md border border-slate-200 bg-white p-3">
              <RowEditForm
                rowId={row.id}
                price={l.price}
                roomType={l.roomType}
                roomTypeKnown={row.flags.roomTypeKnown}
                districtOld={l.districtOld}
                externalCode={l.externalCode}
                action={row.edit?.action ?? "auto"}
              />
            </div>
          </details>
        )}
      </div>
    </li>
  );
}
