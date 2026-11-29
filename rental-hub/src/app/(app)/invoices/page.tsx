import Link from "next/link";
import { Download, Filter } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { formatDate, formatVND, isValidPeriod, periodLabel, todayISO } from "@/core/format";
import { INVOICE_STATUS } from "@/core/labels";
import type { InvoiceStatus } from "@/db/schema/billing";
import { buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Form";
import { EmptyState, PageHeader } from "@/components/ui/Page";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { cn } from "@/components/ui/cn";
import { INVOICE_FILTER_STATUSES, isUuid, listBuildingsForUser, listInvoices } from "@/modules/billing/queries";
import { isOverdue, remainingOf } from "@/modules/billing/logic";
import { first, type SearchParams } from "@/modules/billing/params";
import { InvoiceStatusBadge } from "@/modules/billing/components/InvoiceStatus";
import { AutoSubmitSelect } from "@/modules/billing/components/AutoSubmitSelect";

export const metadata = { title: "Hóa đơn & công nợ" };

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "unpaid", label: "Còn nợ" },
  { value: "overdue", label: "Quá hạn" },
  ...(Object.entries(INVOICE_STATUS) as [InvoiceStatus, { label: string }][]).map(([value, v]) => ({ value, label: v.label })),
];

export default async function InvoicesPage(props: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("invoice.view");
  const sp = await props.searchParams;
  const buildings = await listBuildingsForUser(user);
  const buildingId = first(sp.buildingId);
  const period = first(sp.period);
  const statusRaw = first(sp.status);
  const status = (INVOICE_FILTER_STATUSES as readonly string[]).includes(statusRaw ?? "") ? (statusRaw as (typeof INVOICE_FILTER_STATUSES)[number]) : undefined;
  const roomId = first(sp.roomId);
  const page = Math.max(1, Number(first(sp.page)) || 1);
  const filter = {
    buildingId: isUuid(buildingId) && buildings.some((b) => b.id === buildingId) ? buildingId : undefined,
    period: isValidPeriod(period) ? period : undefined,
    status,
    roomId: isUuid(roomId) ? roomId : undefined,
  };
  const res = await listInvoices(user, { ...filter, page, pageSize: 50 });
  const today = todayISO();
  const pages = Math.max(1, Math.ceil(res.count / res.pageSize));
  const qs = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const merged = { ...filter, page: undefined as number | undefined, ...over };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") p.set(k, String(v));
    const s = p.toString();
    return s ? `/invoices?${s}` : "/invoices";
  };
  const exportQs = new URLSearchParams();
  if (filter.buildingId) exportQs.set("buildingId", filter.buildingId);
  if (filter.period) exportQs.set("period", filter.period);

  return (
    <>
      <PageHeader
        title="Hóa đơn & công nợ"
        description={`${res.count} hóa đơn · tổng ${formatVND(res.sumTotal)} · đã thu ${formatVND(res.sumPaid)} · còn ${formatVND(Math.max(0, res.sumTotal - res.sumPaid))}`}
        actions={<a href={`/api/invoices/export?${exportQs}`} className={buttonClass("secondary", "sm")}><Download className="size-4" /> Xuất CSV</a>}
      />

      <form method="get" action="/invoices" className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        {filter.roomId && <input type="hidden" name="roomId" value={filter.roomId} />}
        <AutoSubmitSelect name="buildingId" defaultValue={filter.buildingId ?? ""} aria-label="Tòa nhà" className="col-span-2 sm:w-64">
          <option value="">Tất cả tòa nhà</option>
          {buildings.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
        </AutoSubmitSelect>
        <Input type="month" name="period" defaultValue={filter.period ?? ""} aria-label="Kỳ" className="sm:w-44" />
        <AutoSubmitSelect name="status" defaultValue={status ?? ""} aria-label="Trạng thái" className="sm:w-44">
          <option value="">Mọi trạng thái</option>
          {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </AutoSubmitSelect>
        <button className={buttonClass("secondary", "md", "col-span-2 sm:col-span-1")}><Filter className="size-4" /> Lọc</button>
        {(filter.buildingId || filter.period || filter.status || filter.roomId) && (
          <Link href="/invoices" className={buttonClass("ghost", "md", "col-span-2 sm:col-span-1")}>Xóa lọc</Link>
        )}
      </form>

      <Card>
        {res.rows.length === 0 ? (
          <EmptyState title="Không có hóa đơn phù hợp" description="Thử đổi bộ lọc, hoặc lập hóa đơn ở trang Chỉ số & Hóa đơn." action={<Link href="/billing" className={buttonClass("secondary", "sm")}>Đến Chỉ số & Hóa đơn</Link>} />
        ) : (
          <>
            <div className="hidden lg:block">
              <Table>
                <THead>
                  <TR>
                    <TH>Mã</TH><TH>Phòng</TH><TH>Khách</TH><TH>Kỳ</TH>
                    <TH className="text-right">Tổng</TH><TH className="text-right">Đã thu</TH><TH className="text-right">Còn nợ</TH>
                    <TH>Hạn</TH><TH>Trạng thái</TH>
                  </TR>
                </THead>
                <TBody>
                  {res.rows.map((r) => {
                    const od = isOverdue(r, today);
                    const debt = r.status === "void" || r.status === "draft" ? 0 : remainingOf(r);
                    return (
                      <TR key={r.id} className={cn(od && "bg-red-50/60 hover:bg-red-50", r.status === "void" && "opacity-60")}>
                        <TD><Link href={`/invoices/${r.id}`} className="font-medium text-brand-700 hover:underline">{r.code}</Link></TD>
                        <TD className="whitespace-nowrap">{r.roomCode} <span className="text-xs text-slate-400">{r.buildingCode}</span></TD>
                        <TD className="max-w-44 truncate">{r.tenantName ?? "—"}</TD>
                        <TD className="whitespace-nowrap">{periodLabel(r.period)}</TD>
                        <TD className="text-right tabular-nums font-medium">{formatVND(r.total)}</TD>
                        <TD className="text-right tabular-nums text-emerald-700">{formatVND(r.paidAmount)}</TD>
                        <TD className={cn("text-right tabular-nums font-semibold", debt > 0 ? "text-red-600" : "text-slate-400")}>{formatVND(debt)}</TD>
                        <TD className={cn("whitespace-nowrap", od && "font-semibold text-red-600")}>{formatDate(r.dueDate)}</TD>
                        <TD><InvoiceStatusBadge inv={r} today={today} /></TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </div>
            <ul className="divide-y divide-slate-100 lg:hidden">
              {res.rows.map((r) => {
                const od = isOverdue(r, today);
                const debt = r.status === "void" || r.status === "draft" ? 0 : remainingOf(r);
                return (
                  <li key={r.id} className={cn(od && "bg-red-50/60", r.status === "void" && "opacity-60")}>
                    <Link href={`/invoices/${r.id}`} className="block px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">Phòng {r.roomCode} <span className="text-xs font-normal text-slate-400">{r.buildingCode}</span></p>
                          <p className="truncate text-xs text-slate-500">{r.tenantName ?? "—"} · {periodLabel(r.period)}</p>
                        </div>
                        <InvoiceStatusBadge inv={r} today={today} />
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                        <div><p className="text-slate-500">Tổng</p><p className="font-semibold tabular-nums text-slate-900">{formatVND(r.total)}</p></div>
                        <div><p className="text-slate-500">Còn nợ</p><p className={cn("font-semibold tabular-nums", debt > 0 ? "text-red-600" : "text-slate-400")}>{formatVND(debt)}</p></div>
                        <div><p className="text-slate-500">Hạn</p><p className={cn("font-medium", od ? "text-red-600" : "text-slate-700")}>{formatDate(r.dueDate)}</p></div>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-slate-400">{r.code}</p>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {pages > 1 && (
              <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-sm">
                <span className="text-slate-500">Trang {res.page}/{pages}</span>
                <div className="flex gap-2">
                  {res.page > 1 && <Link href={qs({ page: res.page - 1 })} className={buttonClass("secondary", "sm")}>‹ Trước</Link>}
                  {res.page < pages && <Link href={qs({ page: res.page + 1 })} className={buttonClass("secondary", "sm")}>Sau ›</Link>}
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}
