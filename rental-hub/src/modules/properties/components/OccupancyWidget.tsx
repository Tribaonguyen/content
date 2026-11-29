import Link from "next/link";
import { StatCard, EmptyState } from "@/components/ui/Page";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { cn } from "@/components/ui/cn";
import type { DashboardWidgetProps } from "@/core/modules";
import { getOccupancySummary } from "../queries";
import { formatPercent, occupancyRate } from "../logic";
import { rateTone } from "./OccupancyBar";

/** Widget trang tổng quan: tình trạng phòng trong phạm vi user + bảng theo tòa. */
export async function OccupancyWidget({ user }: DashboardWidgetProps) {
  const { total, byBuilding } = await getOccupancySummary(user);
  if (!byBuilding.length) {
    return <EmptyState title="Chưa có tòa nhà nào trong phạm vi của bạn" className="py-6" />;
  }
  const rate = occupancyRate(total);
  const tone = rate === null ? "default" : rate >= 0.9 ? "good" : rate >= 0.75 ? "warn" : "bad";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        <StatCard label="Lấp đầy" value={formatPercent(rate)} tone={tone} hint="Đang ở + sắp trống" />
        <StatCard label="Tổng phòng" value={total.total} href="/buildings" />
        <StatCard label="Đang ở" value={total.occupied} />
        <StatCard label="Trống" value={total.vacant} tone={total.vacant ? "good" : "default"} />
        <StatCard label="Sắp trống" value={total.notice} tone={total.notice ? "warn" : "default"} />
        <StatCard label="Giữ chỗ" value={total.reserved} />
        <StatCard label="Bảo trì" value={total.maintenance} tone={total.maintenance ? "bad" : "default"} />
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200">
        <Table>
          <THead>
            <TR>
              <TH>Tòa nhà</TH>
              <TH className="text-right">Lấp đầy</TH>
              <TH className="text-right">Trống</TH>
              <TH className="hidden text-right sm:table-cell">Sắp trống</TH>
              <TH className="hidden text-right sm:table-cell">Tổng</TH>
              <TH className="text-right"><span className="sr-only">Xem</span></TH>
            </TR>
          </THead>
          <TBody>
            {byBuilding.map((b) => {
              const r = occupancyRate(b.counts);
              return (
                <TR key={b.id}>
                  <TD className="max-w-48">
                    <Link href={`/buildings/${b.id}`} className="block truncate font-medium text-slate-900 hover:text-brand-700">
                      {b.name}
                    </Link>
                    <span className="text-xs text-slate-500">{b.code}</span>
                  </TD>
                  <TD className={cn("text-right font-semibold tabular-nums", rateTone(r))}>{formatPercent(r)}</TD>
                  <TD className="text-right tabular-nums">{b.counts.vacant}</TD>
                  <TD className="hidden text-right tabular-nums sm:table-cell">{b.counts.notice}</TD>
                  <TD className="hidden text-right tabular-nums sm:table-cell">{b.counts.total}</TD>
                  <TD className="text-right">
                    {b.counts.vacant > 0 ? (
                      <Link href={`/buildings/${b.id}?status=vacant`} className="whitespace-nowrap text-sm font-medium text-brand-700 hover:underline">
                        Xem phòng trống
                      </Link>
                    ) : (
                      <Link href={`/buildings/${b.id}`} className="whitespace-nowrap text-sm text-slate-500 hover:underline">Sơ đồ</Link>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
