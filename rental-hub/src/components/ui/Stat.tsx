import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { RoomStatus } from "@/db/schema/core";
import { cn } from "./cn";

type StatTone = "default" | "good" | "warn" | "bad" | "info";

const toneRing: Record<StatTone, { icon: string; value: string }> = {
  default: { icon: "bg-slate-100 text-slate-600", value: "text-slate-900" },
  good: { icon: "bg-emerald-100 text-emerald-700", value: "text-emerald-700" },
  warn: { icon: "bg-amber-100 text-amber-700", value: "text-amber-700" },
  bad: { icon: "bg-red-100 text-red-700", value: "text-red-700" },
  info: { icon: "bg-brand-100 text-brand-700", value: "text-slate-900" },
};

/**
 * Ô SỐ LỚN bấm được: icon + số to + nhãn 2–3 chữ (+ 1 dòng phụ ngắn).
 *   <BigStat href="/logbook?status=unresolved" icon={Wrench} value={3} label="Sự cố đang mở" tone="bad" />
 * `size="sm"` cho hàng ô nhỏ (vd khối Sale / Đầu tư của admin).
 */
export function BigStat({
  href, icon: Icon, value, label, sub, tone = "default", size = "lg", className,
}: {
  href?: string;
  icon?: ComponentType<{ className?: string }>;
  value: ReactNode;
  label: ReactNode;
  sub?: ReactNode;
  tone?: StatTone;
  size?: "lg" | "sm";
  className?: string;
}) {
  const t = toneRing[tone];
  const lg = size === "lg";
  const inner = (
    <div
      className={cn(
        "group flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-sm transition-colors",
        href && "hover:border-brand-300 active:bg-slate-50",
        lg ? "gap-2 p-4" : "gap-1 p-3",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        {Icon && (
          <span className={cn("grid shrink-0 place-items-center rounded-xl", t.icon, lg ? "size-10" : "size-8")}>
            <Icon className={lg ? "size-5" : "size-4"} />
          </span>
        )}
        {href && <ChevronRight className="size-4 text-slate-300 group-hover:text-brand-500" />}
      </div>
      <p className={cn("font-bold leading-none tabular-nums", t.value, lg ? "text-3xl sm:text-4xl" : "text-xl")}>{value}</p>
      <p className={cn("font-medium text-slate-700", lg ? "text-sm" : "text-xs")}>{label}</p>
      {sub && <div className="text-xs leading-snug text-slate-500">{sub}</div>}
    </div>
  );
  return href ? <Link href={href} className="block h-full">{inner}</Link> : inner;
}

/**
 * Màu trạng thái phòng THỐNG NHẤT toàn hệ thống (giao diện mới):
 * Trống = xanh lá · Sắp trống = xanh nhạt · Giữ chỗ = vàng · Đang ở = xám · Bảo trì = đỏ nhạt.
 */
export const ROOM_STATUS_UI: Record<RoomStatus, { label: string; dot: string; chip: string; tile: string }> = {
  vacant: { label: "Trống", dot: "bg-emerald-500", chip: "bg-emerald-100 text-emerald-800 ring-emerald-300", tile: "bg-emerald-50 border-emerald-400 text-emerald-900" },
  notice: { label: "Sắp trống", dot: "bg-emerald-300", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200", tile: "bg-emerald-50/50 border-emerald-200 text-emerald-800" },
  reserved: { label: "Giữ chỗ", dot: "bg-amber-400", chip: "bg-amber-100 text-amber-800 ring-amber-300", tile: "bg-amber-50 border-amber-300 text-amber-900" },
  occupied: { label: "Đang ở", dot: "bg-slate-400", chip: "bg-slate-100 text-slate-700 ring-slate-200", tile: "bg-slate-50 border-slate-200 text-slate-700" },
  maintenance: { label: "Bảo trì", dot: "bg-red-300", chip: "bg-red-50 text-red-700 ring-red-200", tile: "bg-red-50 border-red-200 text-red-800" },
};

/** Chấm màu trạng thái phòng (kèm nhãn ẩn cho trình đọc màn hình). */
export function StatusDot({ status, className }: { status: RoomStatus; className?: string }) {
  const s = ROOM_STATUS_UI[status];
  if (!s) return null;
  return (
    <span className={cn("inline-block size-2.5 shrink-0 rounded-full", s.dot, className)} title={s.label}>
      <span className="sr-only">{s.label}</span>
    </span>
  );
}

/** Chip trạng thái phòng: chấm màu + nhãn ngắn. `size="lg"` cho đầu trang phòng. */
export function RoomStatusChip({ status, size = "md", className }: { status: RoomStatus; size?: "md" | "lg"; className?: string }) {
  const s = ROOM_STATUS_UI[status];
  if (!s) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-semibold ring-1 ring-inset",
        s.chip,
        size === "lg" ? "px-3 py-1 text-sm" : "px-2 py-0.5 text-xs",
        className,
      )}
    >
      <span className={cn("size-2 rounded-full", s.dot)} aria-hidden />
      {s.label}
    </span>
  );
}

/** Thanh tiến độ đơn giản (0..1, >1 = vượt → đỏ). */
export function ProgressBar({ value, className, label }: { value: number | null; className?: string; label?: string }) {
  const v = value ?? 0;
  const pct = Math.max(0, Math.min(1, v)) * 100;
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-slate-100", className)} role="progressbar"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label}>
      <div className={cn("h-full rounded-full", v > 1 ? "bg-red-500" : v > 0.9 ? "bg-amber-500" : "bg-brand-500")} style={{ width: `${pct}%` }} />
    </div>
  );
}
