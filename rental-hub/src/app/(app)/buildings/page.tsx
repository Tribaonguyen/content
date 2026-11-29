import { Plus } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { PageHeader, EmptyState } from "@/components/ui/Page";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { listBuildings, listInvestorOptions } from "@/modules/properties/queries";
import { formatPercent, occupancyRate, sumCounts } from "@/modules/properties/logic";
import { BuildingCard } from "@/modules/properties/components/BuildingCard";
import { BuildingFilters } from "@/modules/properties/components/BuildingFilters";

export const metadata = { title: "Tòa nhà & Phòng" };

const one = (v: string | string[] | undefined) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

export default async function BuildingsPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("building.view");
  const sp = await props.searchParams;
  const investorId = one(sp.investorId);
  const q = one(sp.q);
  const [items, investors] = await Promise.all([listBuildings(user, { investorId, q }), listInvestorOptions(user)]);
  const total = sumCounts(items.map((b) => b.counts));
  const canCreate = can(user, "building.create");
  const filtered = !!(investorId || q);

  return (
    <>
      <PageHeader
        title="Tòa nhà & Phòng"
        description={
          items.length
            ? `${items.length} tòa · ${total.total} phòng · trống ${total.vacant} · lấp đầy ${formatPercent(occupancyRate(total))}`
            : "Danh mục tòa nhà và sơ đồ phòng"
        }
        actions={canCreate && (
          <ButtonLink href="/buildings/new"><Plus className="size-4" /> Thêm tòa</ButtonLink>
        )}
      />

      <div className="mb-4">
        <BuildingFilters key={`${investorId ?? ""}|${q ?? ""}`} investors={investors} investorId={investorId} q={q} />
      </div>

      {items.length === 0 ? (
        <Card>
          <EmptyState
            title={filtered ? "Không tìm thấy tòa nhà phù hợp" : "Chưa có tòa nhà nào"}
            description={
              filtered
                ? "Thử bỏ bớt điều kiện lọc hoặc tìm theo tên phường/quận cũ."
                : canCreate
                  ? "Thêm tòa nhà đầu tiên để bắt đầu nạp phòng."
                  : "Bạn chưa được phân quyền tòa nhà nào. Liên hệ quản trị hệ thống."
            }
            action={!filtered && canCreate && <ButtonLink href="/buildings/new"><Plus className="size-4" /> Thêm tòa</ButtonLink>}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((b) => <BuildingCard key={b.id} b={b} />)}
        </div>
      )}
    </>
  );
}
