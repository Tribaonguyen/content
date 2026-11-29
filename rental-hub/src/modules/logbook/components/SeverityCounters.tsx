import Link from "next/link";
import { cn } from "@/components/ui/cn";
import { LOG_SEVERITY } from "@/core/labels";
import type { SeverityCounts } from "../queries";
import { SEVERITIES_DESC } from "../logic";
import { SEVERITY_DOT, SEVERITY_TEXT } from "./shared";

/** Bộ đếm việc chưa xong theo mức độ — mỗi ô là link lọc nhanh. */
export function SeverityCounters({
  counts, hrefFor, activeSeverity,
}: {
  counts: SeverityCounts;
  hrefFor: (severity: (typeof SEVERITIES_DESC)[number]) => string;
  activeSeverity?: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
      {SEVERITIES_DESC.map((s) => {
        const c = counts[s];
        const total = c.open + c.in_progress;
        return (
          <Link
            key={s}
            href={hrefFor(s)}
            className={cn(
              "rounded-xl border bg-white p-3 shadow-sm transition-colors hover:border-slate-300",
              activeSeverity === s ? "border-brand-500 ring-2 ring-brand-500/20" : "border-slate-200",
            )}
          >
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <span className={cn("size-2 rounded-full", SEVERITY_DOT[s])} aria-hidden />
              {LOG_SEVERITY[s].label}
            </p>
            <p className={cn("mt-1 text-2xl font-bold tabular-nums", total > 0 ? SEVERITY_TEXT[s] : "text-slate-300")}>{total}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {total === 0 ? "Không có việc tồn" : `${c.open} chưa xử lý · ${c.in_progress} đang xử lý`}
            </p>
          </Link>
        );
      })}
    </div>
  );
}
