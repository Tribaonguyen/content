import Link from "next/link";
import { CalendarDays, Lock, Plus, Store, Users, Wallet } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { formatDateTime, formatVNDShort, todayISO } from "@/core/format";
import { LEAD_STAGE } from "@/core/labels";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, TabLinks } from "@/components/ui/Page";
import { ButtonLink, buttonClass } from "@/components/ui/Button";
import { Select } from "@/components/ui/Form";
import { cn } from "@/components/ui/cn";
import { PIPELINE_STAGES, buildQuery, dayLabel, groupByDay, isStage, one, type SearchParamsLike } from "@/modules/sales/logic";
import { countOverdueViewings, getPipeline, getSalesDashboard, listSalesPeople, resolveSalesTarget, type PipelineLead } from "@/modules/sales/queries";
import { Budget, HoldBadge, WhenText } from "@/modules/sales/components/bits";
import { MoreMenu, menuItemCls } from "@/modules/sales/components/board-bits";

export const metadata = { title: "Khách sale" };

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
  
  const [dash, pipe, people, overdue] = await Promise.all([
    getSalesDashboard(user, target),
    getPipeline(user, target),
    viewAll ? listSalesPeople() : Promise.resolve([]),
    countOverdueViewings(user),
  ]);
  // Tab giai đoạn trên điện thoại: mặc định giai đoạn đầu tiên đang có khách
  const mobileStage = isStage(stageParam) ? stageParam : PIPELINE_STAGES.find((st) => pipe[st].length > 0) ?? "new";
  const today = todayISO();
  const showOwner = target === "all";
  const groups = groupByDay(dash.viewings, (v) => v.scheduledAt);
  const targetName = target === "all" ? "Cả đội" : target === user.id ? "Của tôi" : people.find((p) => p.id === target)?.name ?? "Sale";
  const stageHref = (s: string) => `/sales${buildQuery({ sale: saleParam, stage: s })}`;

  const todayViewings = groups.find((g) => g.day === today)?.items ?? [];
  const laterViewings = groups.filter((g) => g.day !== today).flatMap((g) => g.items).slice(0, 3);
  const hasTodo = todayViewings.length > 0 || dash.holds.length > 0 || dash.pool > 0 || overdue > 0;

  return (
    <>
      <div className="mb-4 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Khách</h1>
          <p className="text-sm text-slate-500">{dash.caring} đang chăm sóc{viewAll ? ` · ${targetName}` : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          {canManage && <span className="hidden lg:block"><ButtonLink href="/sales/leads/new"><Plus className="size-4" /> Khách mới</ButtonLink></span>}
          <MoreMenu>
            <Link href="/sales/leads" className={menuItemCls}><Users className="size-4" /> Danh sách khách</Link>
            <Link href="/sales/viewings" className={menuItemCls}><CalendarDays className="size-4" /> Lịch xem</Link>
            <Link href="/sales/deals" className={menuItemCls}><Wallet className="size-4" /> Chốt & hoa hồng</Link>
            <Link href="/sales/inventory" className={menuItemCls}><Store className="size-4" /> Tìm phòng nâng cao</Link>
            {viewAll && (
              <form method="get" className="flex gap-1 border-t border-slate-100 p-2">
                <Select name="sale" defaultValue={saleParam ?? ""} aria-label="Lọc theo sale" className="h-9 flex-1">
                  <option value="">Của tôi</option>
                  <option value="all">Cả đội</option>
                  {people.filter((p) => p.id !== user.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
                <button className={buttonClass("secondary", "sm", "h-9")}>Xem</button>
              </form>
            )}
          </MoreMenu>
        </div>
      </div>

      <Card className="mb-4">
        <CardHeader title="Việc hôm nay" />
        <CardBody className="space-y-3">
          {!hasTodo && <p className="text-sm text-slate-500">Không có việc gấp. Mở <Link href="/sales/board" className="font-medium text-brand-700 underline">Phòng trống</Link> để gửi khách nhé.</p>}
          {(dash.pool > 0 || overdue > 0) && (
            <div className="flex flex-wrap gap-2 text-sm">
              {dash.pool > 0 && (
                <Link href="/sales/leads?tab=pool" className="rounded-full bg-orange-50 px-3 py-1 font-medium text-orange-700 ring-1 ring-orange-200">
                  {dash.pool} khách chưa có người nhận
                </Link>
              )}
              {overdue > 0 && (
                <Link href="/sales/viewings?when=past" className="rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-800 ring-1 ring-amber-200">
                  {overdue} lịch xem chưa ghi kết quả
                </Link>
              )}
            </div>
          )}
          {todayViewings.length > 0 && (
            <ul className="space-y-1.5">
              {todayViewings.map((v) => (
                <li key={v.id} className="flex items-start gap-3 text-sm">
                  <b className="w-12 shrink-0 text-slate-900"><WhenText date={v.scheduledAt} /></b>
                  <span className="min-w-0">
                    <Link href={`/sales/leads/${v.leadId}`} className="font-medium text-slate-900 hover:text-brand-700">Dẫn xem · {v.leadName}</Link>
                    <span className="block truncate text-xs text-slate-500">{v.itemTitle}{showOwner ? ` · ${v.salesName}` : ""}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {dash.holds.length > 0 && (
            <ul className="space-y-1.5">
              {dash.holds.map((h) => (
                <li key={h.hold.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <Link href={`/sales/inventory/${h.hold.itemType}/${h.hold.roomId ?? h.hold.listingId}`} className="min-w-0 truncate font-medium text-slate-900 hover:text-brand-700">
                    <Lock className="mr-1 inline size-3.5 text-amber-600" />{h.itemTitle}{h.leadName ? ` · ${h.leadName}` : ""}
                  </Link>
                  <HoldBadge salesName={h.salesName} expiresAt={h.hold.expiresAt} mine={h.hold.salesId === user.id} />
                </li>
              ))}
            </ul>
          )}
          {laterViewings.length > 0 && (
            <p className="text-xs text-slate-500">
              Sắp tới: {laterViewings.map((v) => `${dayLabel(todayISO(v.scheduledAt), today)} ${v.leadName}`).join(" · ")} · <Link href="/sales/viewings" className="text-brand-700">tất cả</Link>
            </p>
          )}
          <Link href="/sales/deals" className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
            <span className="text-slate-600">Tháng này: <b className="text-slate-900">{dash.month.deals}</b> chốt</span>
            <span className="font-semibold tabular-nums text-amber-800">HH {formatVNDShort(dash.month.expected)}</span>
          </Link>
        </CardBody>
      </Card>

      <h2 className="mb-2 text-base font-semibold text-slate-900">Khách theo giai đoạn</h2>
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
