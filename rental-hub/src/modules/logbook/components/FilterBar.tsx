import Link from "next/link";
import type { ReactNode } from "react";
import { DoorOpen, Search, X } from "lucide-react";
import { Input } from "@/components/ui/Form";
import { buttonClass } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { LOG_CATEGORY, LOG_SEVERITY } from "@/core/labels";
import {
  ALL_CATEGORIES, SEVERITIES_DESC, STATUS_FILTERS, hasActiveFilters, logbookHref, type LogFilters,
} from "../logic";
import { AutoSubmitSelect } from "./AutoSubmitSelect";

function Chip({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors",
        active ? "border-brand-600 bg-brand-600 text-white shadow-sm" : "border-slate-300 bg-white text-slate-600 hover:border-slate-400 hover:text-slate-900",
      )}
    >
      {children}
    </Link>
  );
}

function ChipRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="hidden w-20 shrink-0 text-xs font-medium uppercase tracking-wide text-slate-400 sm:block">{label}</span>
      {/* Cuộn ngang trên điện thoại, kéo sát mép màn hình */}
      <div className="-mx-4 flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0" aria-label={label}>
        {children}
      </div>
    </div>
  );
}

/** Hidden inputs giữ các bộ lọc khác khi gửi form GET. */
function Keep({ f, omit }: { f: LogFilters; omit: (keyof LogFilters)[] }) {
  const pairs: [string, string | undefined][] = [
    ["buildingId", f.buildingId], ["roomId", f.roomId], ["category", f.category], ["status", f.status],
    ["severity", f.severity], ["q", f.q], ["system", f.hideSystem ? "0" : undefined],
  ];
  return (
    <>
      {pairs
        .filter(([k, v]) => v && !omit.includes((k === "system" ? "hideSystem" : k) as keyof LogFilters))
        .map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    </>
  );
}

export function FilterBar({
  filters: f, buildings, room,
}: {
  filters: LogFilters;
  buildings: { id: string; code: string; name: string }[];
  room: { id: string; code: string; buildingName: string } | null;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        {buildings.length > 1 && (
          <form action="/logbook" className="sm:w-72">
            <Keep f={f} omit={["buildingId", "roomId"]} />
            <label htmlFor="lb-building" className="sr-only">Tòa nhà</label>
            <AutoSubmitSelect id="lb-building" name="buildingId" defaultValue={f.buildingId ?? ""} className="h-11 sm:h-10">
              <option value="">Tất cả tòa nhà ({buildings.length})</option>
              {buildings.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
            </AutoSubmitSelect>
            <button type="submit" className="sr-only">Lọc theo tòa</button>
          </form>
        )}
        <form action="/logbook" className="flex flex-1 gap-2" role="search">
          <Keep f={f} omit={["q"]} />
          <label htmlFor="lb-q" className="sr-only">Tìm trong nhật ký</label>
          <Input id="lb-q" name="q" type="search" defaultValue={f.q ?? ""} placeholder="Tìm tiêu đề, nội dung..." className="h-11 sm:h-10" />
          <button type="submit" className={buttonClass("secondary", "md", "h-11 shrink-0 sm:h-10")} aria-label="Tìm">
            <Search className="size-4" /> <span className="hidden sm:inline">Tìm</span>
          </button>
        </form>
      </div>

      {room && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-800">
          <DoorOpen className="size-4 shrink-0" aria-hidden />
          <span>Đang xem nhật ký <b>Phòng {room.code}</b> · {room.buildingName}</span>
          <Link href={logbookHref(f, { roomId: undefined })} className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium hover:bg-brand-100">
            <X className="size-4" aria-hidden /> Bỏ lọc phòng
          </Link>
        </div>
      )}

      <ChipRow label="Loại">
        <Chip href={logbookHref(f, { category: undefined })} active={!f.category}>Tất cả loại</Chip>
        {ALL_CATEGORIES.map((c) => (
          <Chip key={c} href={logbookHref(f, { category: f.category === c ? undefined : c })} active={f.category === c}>
            {LOG_CATEGORY[c].label}
          </Chip>
        ))}
      </ChipRow>

      <ChipRow label="Xử lý">
        {STATUS_FILTERS.map((s) => (
          <Chip key={s.label} href={logbookHref(f, { status: s.value })} active={f.status === s.value}>{s.label}</Chip>
        ))}
      </ChipRow>

      <ChipRow label="Mức độ">
        <Chip href={logbookHref(f, { severity: undefined })} active={!f.severity}>Mọi mức độ</Chip>
        {SEVERITIES_DESC.map((s) => (
          <Chip key={s} href={logbookHref(f, { severity: f.severity === s ? undefined : s })} active={f.severity === s}>
            {LOG_SEVERITY[s].label}
          </Chip>
        ))}
      </ChipRow>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={logbookHref(f, { hideSystem: !f.hideSystem })}
          scroll={false}
          role="switch"
          aria-checked={f.hideSystem}
          className="inline-flex items-center gap-2.5 rounded-lg py-1 text-sm text-slate-700"
        >
          <span className={cn("relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors", f.hideSystem ? "bg-brand-600" : "bg-slate-300")}>
            <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", f.hideSystem ? "left-[22px]" : "left-0.5")} />
          </span>
          Ẩn nhật ký hệ thống
        </Link>
        {hasActiveFilters(f) && (
          <Link href="/logbook" className="text-sm font-medium text-slate-500 hover:text-slate-900">Xóa tất cả bộ lọc</Link>
        )}
      </div>
    </div>
  );
}
