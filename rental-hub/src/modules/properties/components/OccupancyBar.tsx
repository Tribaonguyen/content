import { cn } from "@/components/ui/cn";
import { ROOM_STATUS } from "@/core/labels";
import type { RoomStatus } from "@/db/schema/core";
import { formatPercent, occupancyRate, type StatusCounts } from "../logic";
import { toneDot } from "./tone";

/** Thứ tự hiển thị: đã có khách → giữ chỗ → trống → bảo trì. */
const ORDER: RoomStatus[] = ["occupied", "notice", "reserved", "vacant", "maintenance"];

/** Thanh phân bổ trạng thái phòng (stacked bar) + tỷ lệ lấp đầy. */
export function OccupancyBar({ counts, className, showLegend = true }: { counts: StatusCounts; className?: string; showLegend?: boolean }) {
  const rate = occupancyRate(counts);
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-slate-500">Lấp đầy</span>
        <span className={cn("text-lg font-bold tabular-nums", rateTone(rate))}>{formatPercent(rate)}</span>
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`Tỷ lệ lấp đầy ${formatPercent(rate)}`}>
        {counts.total > 0 &&
          ORDER.map((s) =>
            counts[s] ? (
              <span key={s} className={toneDot[ROOM_STATUS[s].tone]} style={{ width: `${(counts[s] / counts.total) * 100}%` }} />
            ) : null,
          )}
      </div>
      {showLegend && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
          <li className="font-medium text-slate-900">Tổng {counts.total}</li>
          {ORDER.map((s) => (
            <li key={s} className="inline-flex items-center gap-1">
              <span className={cn("size-2 rounded-full", toneDot[ROOM_STATUS[s].tone])} />
              {ROOM_STATUS[s].label} <b className="tabular-nums text-slate-900">{counts[s]}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Màu chữ cho tỷ lệ lấp đầy: ≥ 90% tốt, ≥ 75% khá, thấp hơn cần chú ý. */
export function rateTone(rate: number | null): string {
  if (rate === null) return "text-slate-400";
  if (rate >= 0.9) return "text-emerald-600";
  if (rate >= 0.75) return "text-amber-600";
  return "text-red-600";
}
