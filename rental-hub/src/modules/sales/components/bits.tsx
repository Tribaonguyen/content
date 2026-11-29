/**
 * Mảnh giao diện dùng chung của module Sale (không hook — dùng được ở server & client component).
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { Clock, Lock, MapPin, Ruler } from "lucide-react";
import { Badge, LabelBadge } from "@/components/ui/Badge";
import { cn } from "@/components/ui/cn";
import { LEAD_STAGE, ROOM_TYPES } from "@/core/labels";
import { formatDate, formatNumber, formatVND, formatVNDShort } from "@/core/format";
import type { InventoryItem } from "@/core/inventory-logic";
import { describeFeatures, formatTime } from "../logic";
import type { MatchReason } from "../matching";

/** Lựa chọn dạng chip (checkbox/radio ẩn) — không cần JS, dùng cho form GET lẫn form action. */
export function ChipGroup({
  name, options, selected = [], type = "checkbox", className, size = "md",
}: {
  name: string;
  options: { value: string; label: ReactNode }[];
  selected?: string[];
  type?: "checkbox" | "radio";
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            "cursor-pointer select-none rounded-full border border-slate-300 bg-white font-medium text-slate-700 transition-colors",
            "hover:border-brand-400 has-checked:border-brand-600 has-checked:bg-brand-600 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-brand-500/40",
            size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
          )}
        >
          <input type={type} name={name} value={o.value} defaultChecked={selected.includes(o.value)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function StageBadge({ stage }: { stage: string }) {
  return <LabelBadge map={LEAD_STAGE} value={stage} />;
}

export function SourceBadge({ kind, label }: { kind: "room" | "listing"; label?: string }) {
  return (
    <Badge tone={kind === "room" ? "teal" : "purple"} className="max-w-full truncate">
      {label ?? (kind === "room" ? "Nội bộ" : "Nguồn ngoài")}
    </Badge>
  );
}

export function HoldBadge({ salesName, expiresAt, mine }: { salesName: string; expiresAt: Date | string; mine?: boolean }) {
  const d = typeof expiresAt === "string" ? new Date(expiresAt) : expiresAt;
  return (
    <Badge tone={mine ? "blue" : "amber"}>
      <Lock className="size-3" /> {mine ? "Bạn đang giữ" : `Đang giữ bởi ${salesName}`} đến {formatTime(d)}
    </Badge>
  );
}

export function availabilityText(availableFrom: string | null, today: string): string {
  return availableFrom && availableFrom > today ? `Trống từ ${formatDate(availableFrom)}` : "Trống ngay";
}

export function Budget({ min, max }: { min: number | null; max: number | null }) {
  if (!min && !max) return <span className="text-slate-400">Chưa rõ ngân sách</span>;
  if (min && max) return <span className="tabular-nums">{formatVNDShort(min)} – {formatVNDShort(max)}</span>;
  return <span className="tabular-nums">{min ? `từ ${formatVNDShort(min)}` : `đến ${formatVNDShort(max)}`}</span>;
}

export function ReasonChips({ reasons, max }: { reasons: MatchReason[]; max?: number }) {
  const list = max ? reasons.slice(0, max) : reasons;
  return (
    <div className="flex flex-wrap gap-1">
      {list.map((r, i) => (
        <span
          key={i}
          className={cn(
            "rounded-md px-1.5 py-0.5 text-[11px] font-medium",
            r.tone === "good" ? "bg-emerald-50 text-emerald-700" : r.tone === "bad" ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600",
          )}
        >
          {r.tone === "good" ? "✓ " : r.tone === "bad" ? "✗ " : ""}{r.text}
        </span>
      ))}
    </div>
  );
}

export function ScorePill({ score }: { score: number }) {
  const tone = score >= 80 ? "bg-emerald-600" : score >= 60 ? "bg-amber-500" : "bg-slate-400";
  return <span className={cn("inline-flex h-7 min-w-9 items-center justify-center rounded-full px-2 text-xs font-bold text-white tabular-nums", tone)}>{score}</span>;
}

/** Dòng mô tả gọn 1 mặt hàng (loại · m² · khu vực). */
export function ItemFacts({ item, className }: { item: Pick<InventoryItem, "roomType" | "areaM2" | "addressApprox">; className?: string }) {
  return (
    <p className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500", className)}>
      <span>{ROOM_TYPES[item.roomType] ?? item.roomType}</span>
      {item.areaM2 != null && <span className="inline-flex items-center gap-1"><Ruler className="size-3" />{formatNumber(item.areaM2)} m²</span>}
      {item.addressApprox && <span className="inline-flex items-center gap-1"><MapPin className="size-3" />{item.addressApprox}</span>}
    </p>
  );
}

/** Liên kết tới mặt hàng (nội bộ) kèm tên. */
export function ItemLink({ item, fallback = "Phòng không còn trong kho" }: { item: Pick<InventoryItem, "kind" | "id" | "title"> | null; fallback?: string }) {
  if (!item) return <span className="text-slate-400">{fallback}</span>;
  return <Link href={`/sales/inventory/${item.kind}/${item.id}`} className="font-medium text-slate-900 hover:text-brand-700">{item.title}</Link>;
}

export function FeatureTags({ features, max }: { features: Record<string, unknown>; max?: number }) {
  const list = describeFeatures(features);
  const shown = max ? list.slice(0, max) : list;
  if (!shown.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((f) => <span key={f} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{f}</span>)}
      {max && list.length > max && <span className="text-[11px] text-slate-400">+{list.length - max}</span>}
    </div>
  );
}

export function PriceTag({ price, className }: { price: number; className?: string }) {
  return <span className={cn("font-bold tabular-nums text-slate-900", className)}>{formatVND(price)}<span className="text-xs font-normal text-slate-500">/tháng</span></span>;
}

export function WhenText({ date }: { date: Date }) {
  return <span className="inline-flex items-center gap-1 tabular-nums"><Clock className="size-3.5 text-slate-400" />{formatTime(date)}</span>;
}
