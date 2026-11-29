import { notFound } from "next/navigation";
import { requirePermission, can } from "@/core/auth/session";
import { currentPeriod, isValidPeriod, periodLabel } from "@/core/format";
import { Card } from "@/components/ui/Card";
import { EmptyState, PageHeader } from "@/components/ui/Page";
import { getReadingsGrid, listBuildingsForUser } from "@/modules/billing/queries";
import { first, type SearchParams } from "@/modules/billing/params";
import { BuildingPeriodBar } from "@/modules/billing/components/BuildingPeriodBar";
import { ReadingsGrid } from "@/modules/billing/components/ReadingsGrid";

export const metadata = { title: "Ghi chỉ số" };

export default async function ReadingsPage(props: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("reading.record");
  const sp = await props.searchParams;
  const buildings = await listBuildingsForUser(user);
  if (buildings.length === 0) {
    return (
      <>
        <PageHeader title="Ghi chỉ số" />
        <Card><EmptyState title="Bạn chưa được phân quyền tòa nhà nào" /></Card>
      </>
    );
  }
  const buildingId = first(sp.buildingId) ?? buildings[0].id;
  const p = first(sp.period);
  const period = isValidPeriod(p) ? p : currentPeriod();
  const grid = await getReadingsGrid(user, buildingId, period);
  if (!grid) notFound();

  return (
    <>
      <PageHeader
        title="Ghi chỉ số điện nước"
        description={<>{grid.building.name} · {periodLabel(period)} · đã ghi <b className="text-slate-900">{grid.done}/{grid.total}</b> phòng. Nhấn Enter để sang ô kế tiếp.</>}
        back={can(user, "invoice.view") ? { href: `/billing?buildingId=${buildingId}&period=${period}`, label: "Chỉ số & Hóa đơn" } : undefined}
      />
      <BuildingPeriodBar basePath="/billing/readings" buildings={buildings} buildingId={buildingId} period={period} />
      {grid.rooms.length === 0 ? (
        <Card>
          <EmptyState
            title="Không có phòng nào cần ghi chỉ số"
            description="Kỳ này không có hợp đồng hiệu lực dùng dịch vụ tính theo đồng hồ (điện/nước theo chỉ số)."
          />
        </Card>
      ) : (
        <ReadingsGrid key={`${buildingId}:${period}`} buildingId={buildingId} period={period} rooms={grid.rooms} />
      )}
    </>
  );
}
