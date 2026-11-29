import Link from "next/link";
import { ChevronLeft, Users } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { todayISO } from "@/core/format";
import { searchInventory } from "@/core/inventory";
import { matchesInventoryFilter, normalizeDistrict } from "@/core/inventory-logic";
import { PageHeader, EmptyState } from "@/components/ui/Page";
import { Card } from "@/components/ui/Card";
import { parseInventoryParams, toInventoryFilter, type SearchParamsLike } from "@/modules/sales/logic";
import { leadBrief, leadOptions } from "@/modules/sales/queries";
import { InventoryFilters } from "@/modules/sales/components/InventoryFilters";
import { InventoryPicker } from "@/modules/sales/components/InventoryPicker";
import { toCardItem } from "@/modules/sales/components/card-item";

export const metadata = { title: "Kho phòng bán" };

const MAX_SHOWN = 150;

export default async function SalesInventoryPage(props: { searchParams: Promise<SearchParamsLike> }) {
  const user = await requirePermission("sales.view");
  const p = parseInventoryParams(await props.searchParams);
  const filter = toInventoryFilter(p);
  const today = todayISO();

  // 1 lần đọc kho (đã lọc phạm vi + sắp xếp) → lấy danh sách quận/khu vực cho bộ lọc, rồi lọc theo URL bằng hàm lọc lõi
  const all = await searchInventory(user, { sort: filter.sort });
  const items = all.filter((it) => matchesInventoryFilter(it, filter, today));

  const districtMap = new Map<string, string>();
  for (const it of all) if (it.districtOld && !districtMap.has(normalizeDistrict(it.districtOld))) districtMap.set(normalizeDistrict(it.districtOld), it.districtOld);
  const districts = [...districtMap.values()].sort((a, b) => a.localeCompare(b, "vi"));
  const zones = [...new Set(all.map((i) => i.marketZone).filter((z): z is string => !!z))].sort((a, b) => a.localeCompare(b, "vi"));

  const canShare = can(user, "lead.manage");
  const [leads, lead] = await Promise.all([canShare ? leadOptions(user) : Promise.resolve([]), leadBrief(user, p.leadId)]);
  const internal = items.filter((i) => i.kind === "room").length;

  return (
    <>
      <PageHeader
        back={{ href: "/sales/board", label: "Phòng trống" }}
        title="Kho phòng bán"
        description={`${items.length} phòng · ${internal} nội bộ · ${items.length - internal} nguồn ngoài`}
      />
      {lead && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-800">
          <span className="inline-flex items-center gap-1.5"><Users className="size-4" /> Đang tìm phòng cho <b>{lead.fullName}</b> — chọn phòng rồi bấm “Gửi khách”.</span>
          <Link href={`/sales/leads/${lead.id}`} className="inline-flex items-center gap-1 font-medium hover:underline"><ChevronLeft className="size-4" /> Về hồ sơ khách</Link>
        </div>
      )}
      <InventoryFilters p={p} districts={districts} zones={zones} />
      {items.length === 0 ? (
        <Card>
          <EmptyState title="Không có phòng phù hợp" description="Thử bỏ bớt tiêu chí, nới giá hoặc chọn thêm quận." />
        </Card>
      ) : (
        <>
          {items.length > MAX_SHOWN && (
            <p className="mb-2 text-sm text-slate-500">Hiển thị {MAX_SHOWN}/{items.length} phòng — lọc thêm để thu hẹp.</p>
          )}
          <div className="pb-16">
            <InventoryPicker
              items={items.slice(0, MAX_SHOWN).map((it) => toCardItem(it, user.id))}
              leads={leads}
              defaultLeadId={lead?.id}
              defaultTitle={lead ? `Phòng phù hợp cho ${lead.fullName}` : undefined}
              canShare={canShare}
              today={today}
            />
          </div>
        </>
      )}
    </>
  );
}
