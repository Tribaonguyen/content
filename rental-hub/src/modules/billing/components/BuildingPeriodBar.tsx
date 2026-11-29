import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { currentPeriod, periodLabel, shiftPeriod } from "@/core/format";
import { AutoSubmitSelect } from "./AutoSubmitSelect";

/**
 * Thanh chọn tòa (trong phạm vi) + kỳ (‹ › đổi tháng). Server Component, giữ trạng thái trên URL.
 * `period` = null → không hiện chọn kỳ (vd: trang bảng giá).
 */
export function BuildingPeriodBar({
  basePath, buildings, buildingId, period,
}: {
  basePath: string;
  buildings: { id: string; code: string; name: string }[];
  buildingId: string;
  period: string | null;
}) {
  const href = (p: string) => `${basePath}?buildingId=${buildingId}&period=${p}`;
  const now = currentPeriod();
  return (
    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <form method="get" action={basePath} className="min-w-0 sm:w-80">
        {period && <input type="hidden" name="period" value={period} />}
        <AutoSubmitSelect name="buildingId" defaultValue={buildingId} aria-label="Chọn tòa nhà">
          {buildings.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
        </AutoSubmitSelect>
        <noscript><button className={buttonClass("secondary", "sm", "mt-2")}>Xem</button></noscript>
      </form>
      {period && (
        <div className="flex items-center gap-1 self-start rounded-lg border border-slate-200 bg-white p-1 shadow-sm sm:self-auto">
          <Link href={href(shiftPeriod(period, -1))} className={buttonClass("ghost", "sm", "px-2")} aria-label="Kỳ trước">
            <ChevronLeft className="size-4" />
          </Link>
          <span className="min-w-32 text-center text-sm font-semibold text-slate-900">{periodLabel(period)}</span>
          <Link href={href(shiftPeriod(period, 1))} className={buttonClass("ghost", "sm", "px-2")} aria-label="Kỳ sau">
            <ChevronRight className="size-4" />
          </Link>
          {period !== now && (
            <Link href={href(now)} className={buttonClass("ghost", "sm", "text-brand-700")}>Kỳ hiện tại</Link>
          )}
        </div>
      )}
    </div>
  );
}
