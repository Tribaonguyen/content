import Link from "next/link";
import { CalendarDays, Lock, Plus, Store, Users } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { formatDateTime, formatVND, formatVNDShort, todayISO } from "@/core/format";
import { LEAD_STAGE } from "@/core/labels";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, PageHeader, StatCard, TabLinks } from "@/components/ui/Page";
import { ButtonLink, buttonClass } from "@/components/ui/Button";
import { Select } from "@/components/ui/Form";
import { cn } from "@/components/ui/cn";
import { PIPELINE_STAGES, buildQuery, dayLabel, groupByDay, isStage, one, type SearchParamsLike } from "@/modules/sales/logic";
import { countOverdueViewings, getPipeline, getSalesDashboard, listSalesPeople, resolveSalesTarget, type PipelineLead } from "@/modules/sales/queries";
import { Budget, HoldBadge, WhenText } from "@/modules/sales/components/bits";

export const metadata = { title: "Sale phòng" };

function LeadCard({ l, showOwner }: { l: PipelineLead; showOwner: boolean }) {
  return (
    <Link href={`/sales/leads/${l.id}`} className="block rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm transition-colors hover:border-brand-400">
      <p className="truncate text-sm font-semibold text-slate-900">{l.fullName}</p>
      <p className="truncate text-xs text-slate-600"><Budget min={l.budgetMin} max={l.budgetMax} />{l.desiredAreas.length ? ` · ${l.desiredAreas.slice(0, 2).join(", ")}` : ""}</p>
      <p className="mt-1 truncate text-[11px] text-slate-400">
        {showOwner ? `${l.ownerName ?? "Chưa giao"} · ` : ""}{formatDateTime(l.lastActivityAt)}
      </p>
    </Link>
  );
}

export default async function SalesDashboardPage(props: { searchParams: Promise<SearchParamsLike> }) {
  const user = await requirePermission("sales.view");
  const sp = await props.searchParams;
  const viewAll = can(user, "lead.view_all");
  const canManage = can(user, "lead.manage");
  const saleParam = one(sp.sale);
  const target = resolveSalesTarget(user, saleParam);
  const stageParam = one(sp.stage);
  const mobileStage = isStage(stageParam) ? stageParam : "new";
  const [dash, pipe, people, overdue] = await Promise.all([
    getSalesDashboard(user, target),
    getPipeline(user, target),
    viewAll ? listSalesPeople() : Promise.resolve([]),
    countOverdueViewings(user),
  ]);
  const today = todayISO();
  const showOwner = target === "all";
  const todayCount = dash.viewings.filter((v) => todayISO(v.scheduledAt) === today).length;
  const groups = groupByDay(dash.viewings, (v) => v.scheduledAt);
  const targetName = target === "all" ? "Cả đội" : target === user.id ? "Của tôi" : people.find((p) => p.id === target)?.name ?? "Sale";
  const stageHref = (s: string) => `/sales${buildQuery({ sale: saleParam, stage: s })}`;

  return (
    <>
      <PageHeader
        title="Sale phòng"
        description={`Bảng điều khiển · ${targetName}`}
        actions={
          <>
            {viewAll && (
              <form method="get" className="flex gap-1">
                <Select name="sale" defaultValue={saleParam ?? ""} aria-label="Lọc theo sale" className="h-9 w-44">
                  <option value="">Của tôi</option>
                  <option value="all">Cả đội</option>
                  {people.filter((p) => p.id !== user.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
                <button className={buttonClass("secondary", "sm", "h-9")}>Xem</button>
              </form>
            )}
            <ButtonLink href="/sales/inventory" variant="secondary"><Store className="size-4" /> Kho phòng</ButtonLink>
            <ButtonLink href="/sales/viewings" variant="secondary"><CalendarDays className="size-4" /> Lịch xem</ButtonLink>
            {canManage && <ButtonLink href="/sales/leads/new" className="hidden lg:inline-flex"><Plus className="size-4" /> Khách mới</ButtonLink>}
          </>
        }
      />

      {(dash.pool > 0 || overdue > 0) && (
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          {dash.pool > 0 && (
            <Link href="/sales/leads?tab=pool" className="rounded-full bg-orange-50 px-3 py-1 font-medium text-orange-700 ring-1 ring-orange-200 hover:bg-orange-100">
              <Users className="mr-1 inline size-4" />{dash.pool} khách chưa có người nhận
            </Link>
          )}
          {overdue > 0 && (
            <Link href="/sales/viewings?when=past" className="rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100">
              {overdue} lịch xem chưa ghi kết quả
            </Link>
          )}
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Khách mới tuần này" value={dash.newThisWeek} href="/sales/leads?tab=mine" />
        <StatCard label="Đang chăm sóc" value={dash.caring} href="/sales/leads?tab=mine" />
        <StatCard label="Lịch xem hôm nay" value={todayCount} tone={todayCount ? "warn" : "default"} href="/sales/viewings" />
        <StatCard label="Đang giữ chỗ" value={dash.holds.length} />
        <StatCard label="Chốt tháng này" value={dash.month.deals} tone={dash.month.deals ? "good" : "default"} hint={`Tiền phòng ${formatVNDShort(dash.month.rent)}`} href="/sales/deals" />
        <StatCard label="Hoa hồng tháng" value={<span className="text-lg">{formatVND(dash.month.expected)}</span>}
          hint={`Đã nhận ${formatVNDShort(dash.month.received)} · phần sale ${formatVNDShort(dash.month.share)} · còn chờ ${formatVNDShort(dash.commissionPending)}`} href="/sales/deals" />
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Lịch xem hôm nay & sắp tới" actions={<Link href="/sales/viewings" className="text-sm font-medium text-brand-700 hover:underline">Tất cả →</Link>} />
          <CardBody>
            {groups.length === 0 ? <p className="text-sm text-slate-500">Không có lịch xem trong 7 ngày tới.</p> : (
              <div className="space-y-3">
                {groups.map((g) => (
                  <div key={g.day}>
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{dayLabel(g.day, today)}</p>
                    <ul className="space-y-1.5">
                      {g.items.map((v) => (
                        <li key={v.id} className="flex items-start gap-3 text-sm">
                          <b className="w-12 shrink-0 text-slate-900"><WhenText date={v.scheduledAt} /></b>
                          <span className="min-w-0">
                            <Link href={`/sales/leads/${v.leadId}`} className="font-medium text-slate-900 hover:text-brand-700">{v.leadName}</Link>
                            <span className="block truncate text-xs text-slate-500">{v.itemTitle}{showOwner ? ` · ${v.salesName}` : ""}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Giữ chỗ đang hiệu lực" />
          <CardBody>
            {dash.holds.length === 0 ? <p className="text-sm text-slate-500">Không giữ chỗ phòng nào. Giữ chỗ khi khách hẹn chuyển cọc để tránh trùng.</p> : (
              <ul className="space-y-2">
                {dash.holds.map((h) => (
                  <li key={h.hold.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="min-w-0">
                      <Link href={`/sales/inventory/${h.hold.itemType}/${h.hold.roomId ?? h.hold.listingId}`} className="font-medium text-slate-900 hover:text-brand-700"><Lock className="mr-1 inline size-3.5 text-amber-600" />{h.itemTitle}</Link>
                      {h.leadName && <span className="block text-xs text-slate-500">cho {h.leadName}</span>}
                    </span>
                    <HoldBadge salesName={h.salesName} expiresAt={h.hold.expiresAt} mine={h.hold.salesId === user.id} />
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <h2 className="mb-2 text-base font-semibold text-slate-900">Pipeline khách</h2>
      {/* Mobile: tab giai đoạn */}
      <div className="lg:hidden">
        <TabLinks items={PIPELINE_STAGES.map((s) => ({
          href: stageHref(s), active: s === mobileStage,
          label: <>{LEAD_STAGE[s].label} <span className="text-xs text-slate-400">{pipe[s].length}</span></>,
        }))} />
        {pipe[mobileStage].length === 0 ? (
          <Card><EmptyState className="py-6" title="Không có khách ở giai đoạn này" /></Card>
        ) : (
          <div className="space-y-2">{pipe[mobileStage].map((l) => <LeadCard key={l.id} l={l} showOwner={showOwner} />)}</div>
        )}
      </div>
      {/* Desktop: cột Kanban */}
      <div className="hidden gap-3 lg:grid lg:grid-cols-6">
        {PIPELINE_STAGES.map((s) => (
          <section key={s} className="min-w-0 rounded-xl bg-slate-100/70 p-2">
            <header className="mb-2 flex items-center justify-between px-1">
              <span className={cn("text-sm font-semibold", s === "won" ? "text-emerald-700" : s === "lost" ? "text-slate-500" : "text-slate-800")}>{LEAD_STAGE[s].label}</span>
              <span className="rounded-full bg-white px-2 text-xs font-medium text-slate-600">{pipe[s].length}</span>
            </header>
            <div className="max-h-[32rem] space-y-2 overflow-y-auto">
              {pipe[s].slice(0, 30).map((l) => <LeadCard key={l.id} l={l} showOwner={showOwner} />)}
              {pipe[s].length > 30 && <Link href={`/sales/leads?stage=${s}`} className="block px-1 text-xs font-medium text-brand-700">+{pipe[s].length - 30} khách →</Link>}
            </div>
          </section>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-400">Cột Đã chốt / Thất bại chỉ hiện khách cập nhật trong 30 ngày.</p>

      {canManage && (
        <Link href="/sales/leads/new" aria-label="Khách mới"
          className="fixed bottom-20 right-4 z-30 inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-4 py-3 text-sm font-semibold text-white shadow-lg hover:bg-brand-700 lg:hidden">
          <Plus className="size-5" /> Khách mới
        </Link>
      )}
    </>
  );
}
