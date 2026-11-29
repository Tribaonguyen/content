import Link from "next/link";
import { FilePlus2 } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { currentPeriod, formatDate, formatVND, periodLabel, shiftPeriod } from "@/core/format";
import { COMMISSION_STATUS, DEAL_STATUS } from "@/core/labels";
import { Card } from "@/components/ui/Card";
import { EmptyState, PageHeader, StatCard } from "@/components/ui/Page";
import { LabelBadge } from "@/components/ui/Badge";
import { ButtonLink, buttonClass } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Form";
import { buildQuery, one, type SearchParamsLike } from "@/modules/sales/logic";
import { listDeals, listSalesPeople } from "@/modules/sales/queries";
import { dealOnlyMine } from "@/modules/sales/service";
import { SourceBadge } from "@/modules/sales/components/bits";
import { CancelDealForm, CommissionForm, SignDealButton } from "@/modules/sales/components/LeadActions";

export const metadata = { title: "Chốt & hoa hồng" };

export default async function DealsPage(props: { searchParams: Promise<SearchParamsLike> }) {
  const user = await requirePermission("deal.view");
  const sp = await props.searchParams;
  const monthRaw = one(sp.month);
  const month = monthRaw === "all" ? undefined : monthRaw && /^\d{4}-\d{2}$/.test(monthRaw) ? monthRaw : currentPeriod();
  const mineOnly = dealOnlyMine(user);
  const f = { month, salesId: mineOnly ? undefined : one(sp.salesId), status: one(sp.status), commissionStatus: one(sp.cs) };
  const [{ deals, totals }, people] = await Promise.all([listDeals(user, f), mineOnly ? Promise.resolve([]) : listSalesPeople()]);
  const canSales = can(user, "sales.view");
  const canContract = can(user, "contract.manage");
  const nav = (m: string) => `/sales/deals${buildQuery({ month: m, salesId: f.salesId, status: f.status, cs: f.commissionStatus })}`;

  return (
    <>
      <PageHeader
        title="Chốt & hoa hồng"
        description={month ? periodLabel(month) : "Tất cả thời gian"}
        actions={month && (
          <div className="flex gap-1">
            <Link href={nav(shiftPeriod(month, -1))} className={buttonClass("secondary", "sm")}>‹ Tháng trước</Link>
            <Link href={nav(shiftPeriod(month, 1))} className={buttonClass("secondary", "sm")}>Tháng sau ›</Link>
          </div>
        )}
      />

      <form method="get" className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Input type="month" name="month" defaultValue={month ?? ""} aria-label="Tháng" className="sm:w-44" />
        {!mineOnly && (
          <Select name="salesId" defaultValue={f.salesId ?? ""} aria-label="Sale" className="sm:w-48">
            <option value="">Mọi sale</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        )}
        <Select name="status" defaultValue={f.status ?? ""} aria-label="Trạng thái" className="sm:w-40">
          <option value="">Mọi trạng thái</option>
          {Object.entries(DEAL_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
        <Select name="cs" defaultValue={f.commissionStatus ?? ""} aria-label="Hoa hồng" className="sm:w-44">
          <option value="">Mọi trạng thái hoa hồng</option>
          {Object.entries(COMMISSION_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
        <button className={buttonClass("secondary")}>Lọc</button>
        <Link href={nav("all")} className={buttonClass("ghost")}>Mọi tháng</Link>
      </form>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Số chốt" value={totals.count} />
        <StatCard label="Tổng tiền phòng" value={<span className="text-lg">{formatVND(totals.rent)}</span>} />
        <StatCard label="Hoa hồng dự kiến" value={<span className="text-lg">{formatVND(totals.expected)}</span>} />
        <StatCard label="Đã nhận" value={<span className="text-lg">{formatVND(totals.received)}</span>} tone={totals.received >= totals.expected && totals.expected > 0 ? "good" : "warn"} />
        <StatCard label="Phần sale" value={<span className="text-lg">{formatVND(totals.share)}</span>} />
      </div>

      <Card>
        {deals.length === 0 ? (
          <EmptyState title="Chưa có chốt phòng" description="Ghi nhận chốt từ hồ sơ khách hoặc trang chi tiết phòng." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {deals.map((d) => (
              <li key={d.id} className="grid grid-cols-1 gap-3 px-4 py-3 sm:px-5 lg:grid-cols-[1fr_auto]">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-500">{formatDate(d.closedAt)}</span>
                    <SourceBadge kind={d.itemType === "room" ? "room" : "listing"} />
                    <LabelBadge map={DEAL_STATUS} value={d.status} />
                    <LabelBadge map={COMMISSION_STATUS} value={d.commissionStatus} />
                  </div>
                  <p className="text-sm">
                    {canSales && d.item ? <Link href={`/sales/inventory/${d.item.kind}/${d.item.id}`} className="font-semibold text-slate-900 hover:text-brand-700">{d.item.title}</Link> : <b className="text-slate-900">{d.item?.title ?? "Phòng"}</b>}
                    {" · "}
                    {d.leadVisible ? <Link href={`/sales/leads/${d.leadId}`} className="text-brand-700 hover:underline">{d.leadName}</Link> : <span>{d.leadName}</span>}
                  </p>
                  <p className="text-xs text-slate-600">
                    Sale <b>{d.salesName}</b> · tiền phòng <b className="tabular-nums">{formatVND(d.rentAmount)}</b> · cọc {formatVND(d.depositAmount)}{d.depositReceivedBy ? ` (${d.depositReceivedBy} giữ)` : ""}{d.termMonths ? ` · ${d.termMonths} tháng` : ""}{d.moveInDate ? ` · vào ${formatDate(d.moveInDate)}` : ""}
                  </p>
                  <p className="text-xs text-slate-600">
                    Hoa hồng {d.commissionPct ?? 0}% = <b className="tabular-nums text-amber-800">{formatVND(d.commissionAmount)}</b> · đã nhận <b className="tabular-nums">{formatVND(d.commissionReceived)}</b> · phần sale {formatVND(d.salesShareAmount)}
                  </p>
                  {d.note && <p className="whitespace-pre-line text-xs text-slate-500">{d.note}</p>}
                </div>
                <div className="flex flex-col gap-2 lg:w-72">
                  {d.status === "deposited" && d.roomId && canContract && (
                    <ButtonLink href={`/contracts/new?roomId=${d.roomId}`} size="sm"><FilePlus2 className="size-4" /> Lập hợp đồng</ButtonLink>
                  )}
                  {d.canEdit && d.status !== "cancelled" && (
                    <details className="text-sm">
                      <summary className="cursor-pointer font-medium text-brand-700">Cập nhật hoa hồng / trạng thái</summary>
                      <div className="mt-2 space-y-3">
                        <CommissionForm dealId={d.id} received={d.commissionReceived} expected={d.commissionAmount} />
                        {d.status === "deposited" && <SignDealButton dealId={d.id} />}
                        <CancelDealForm dealId={d.id} />
                      </div>
                    </details>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
