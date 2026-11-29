import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertCircle, CheckCircle2, Download, FileText, Gauge, Receipt, Tags, Wallet } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { currentPeriod, formatDate, formatVND, isValidPeriod, periodLabel, todayISO } from "@/core/format";
import { ButtonLink, buttonClass } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, PageHeader } from "@/components/ui/Page";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { cn } from "@/components/ui/cn";
import { getBillingOverview, listBuildingsForUser, listOverdue } from "@/modules/billing/queries";
import { issueAllDraftsAction } from "@/modules/billing/actions";
import { remainingOf } from "@/modules/billing/logic";
import { first, type SearchParams } from "@/modules/billing/params";
import { BuildingPeriodBar } from "@/modules/billing/components/BuildingPeriodBar";
import { GenerateInvoicesForm } from "@/modules/billing/components/GenerateInvoicesForm";
import { ActionButton } from "@/modules/billing/components/ActionButton";
import { InvoiceStatusBadge } from "@/modules/billing/components/InvoiceStatus";
import { ProgressBar, percent } from "@/modules/billing/components/MoneyBar";

export const metadata = { title: "Chỉ số & Hóa đơn" };

function Step({ n, title, icon: Icon, done, children }: { n: number; title: string; icon: typeof Gauge; done?: boolean; children: React.ReactNode }) {
  return (
    <Card className="flex flex-col">
      <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold", done ? "bg-emerald-100 text-emerald-700" : "bg-brand-50 text-brand-700")}>
          {done ? <CheckCircle2 className="size-5" /> : n}
        </span>
        <h2 className="flex items-center gap-2 font-semibold text-slate-900"><Icon className="size-4 text-slate-400" /> {title}</h2>
      </div>
      <CardBody className="flex flex-1 flex-col gap-3">{children}</CardBody>
    </Card>
  );
}

function Row({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className={cn("font-semibold tabular-nums text-slate-900", className)}>{value}</span>
    </div>
  );
}

export default async function BillingPage(props: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("invoice.view");
  const sp = await props.searchParams;
  const buildings = await listBuildingsForUser(user);
  if (buildings.length === 0) {
    return (
      <>
        <PageHeader title="Chỉ số & Hóa đơn" />
        <Card><EmptyState title="Bạn chưa được phân quyền tòa nhà nào" description="Liên hệ quản trị để được cấp phạm vi dữ liệu." /></Card>
      </>
    );
  }
  const buildingId = first(sp.buildingId) ?? buildings[0].id;
  const p = first(sp.period);
  const period = isValidPeriod(p) ? p : currentPeriod();
  const o = await getBillingOverview(user, buildingId, period);
  if (!o) notFound();
  const overdue = await listOverdue(user, { buildingId });
  const today = todayISO();
  const canManage = can(user, "invoice.manage");
  const canRead = can(user, "reading.record");
  const qs = `buildingId=${buildingId}&period=${period}`;
  const c = o.collection;
  const readingsDone = o.readings.total > 0 && o.readings.done === o.readings.total;

  return (
    <>
      <PageHeader
        title="Chỉ số & Hóa đơn"
        description={`${o.building.name} · ${periodLabel(period)} · ${o.contracts} hợp đồng cần lập hóa đơn`}
        actions={
          <>
            <ButtonLink href={`/billing/services?buildingId=${buildingId}`} variant="secondary" size="sm"><Tags className="size-4" /> Bảng giá</ButtonLink>
            <ButtonLink href={`/invoices?${qs}`} variant="secondary" size="sm"><FileText className="size-4" /> Hóa đơn</ButtonLink>
            <a href={`/api/invoices/export?${qs}`} className={buttonClass("secondary", "sm")}><Download className="size-4" /> Xuất CSV</a>
          </>
        }
      />
      <BuildingPeriodBar basePath="/billing" buildings={buildings} buildingId={buildingId} period={period} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Step n={1} title="Ghi chỉ số" icon={Gauge} done={readingsDone}>
          {o.readings.total === 0 ? (
            <p className="text-sm text-slate-500">Kỳ này không có phòng nào cần ghi chỉ số đồng hồ.</p>
          ) : (
            <>
              <p className="text-3xl font-bold tabular-nums text-slate-900">
                {o.readings.done}<span className="text-lg font-medium text-slate-400">/{o.readings.total}</span>
                <span className="ml-2 text-sm font-medium text-slate-500">phòng đã ghi</span>
              </p>
              <ProgressBar value={o.readings.done / o.readings.total} tone={readingsDone ? "green" : "brand"} />
            </>
          )}
          <div className="mt-auto">
            {canRead ? (
              <ButtonLink href={`/billing/readings?${qs}`} variant={readingsDone ? "secondary" : "primary"} className="w-full">
                {readingsDone ? "Xem / sửa chỉ số" : "Ghi chỉ số"}
              </ButtonLink>
            ) : (
              <p className="text-xs text-slate-400">Bạn không có quyền ghi chỉ số.</p>
            )}
          </div>
        </Step>

        <Step n={2} title="Lập hóa đơn" icon={Receipt} done={o.contracts > 0 && o.notInvoiced.length === 0 && o.drafts === 0}>
          <div className="space-y-1.5">
            <Row label="Chưa lập" value={o.notInvoiced.length} className={o.notInvoiced.length ? "text-amber-700" : undefined} />
            <Row label="Nháp" value={<>{o.drafts}{o.drafts > 0 && <span className="ml-1 text-xs font-normal text-slate-500">({formatVND(o.draftTotal)})</span>}</>} />
            <Row label="Đã phát hành" value={o.issued} className="text-emerald-700" />
            {o.voided > 0 && <Row label="Đã hủy" value={o.voided} className="text-slate-400" />}
          </div>
          {!readingsDone && o.readings.total > 0 && o.notInvoiced.length > 0 && (
            <p className="flex items-start gap-1.5 text-xs text-amber-700">
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" /> Phòng chưa đủ chỉ số sẽ bị bỏ qua — có thể lập trước rồi lập tiếp sau.
            </p>
          )}
          <div className="mt-auto space-y-2">
            {canManage && o.contracts > 0 && (
              <GenerateInvoicesForm buildingId={buildingId} period={period} readingsHref={`/billing/readings?${qs}`} pending={o.notInvoiced.length} />
            )}
            {canManage && (o.drafts > 0 || o.issued > 0) && (
              <ActionButton
                action={issueAllDraftsAction}
                fields={{ buildingId, period }}
                variant={o.drafts > 0 ? "success" : "secondary"}
                block
                disabled={o.drafts === 0}
                pendingText="Đang phát hành..."
                confirmText={`Phát hành ${o.drafts} hóa đơn nháp ${periodLabel(period)}? Sau khi phát hành sẽ không sửa được (chỉ hủy & lập lại).`}
              >
                {o.drafts > 0 ? `Phát hành tất cả nháp (${o.drafts})` : "Không còn hóa đơn nháp"}
              </ActionButton>
            )}
            {o.contracts === 0 && <p className="text-sm text-slate-500">Không có hợp đồng nào có hiệu lực trong kỳ này.</p>}
            <ButtonLink href={`/invoices?${qs}`} variant="ghost" className="w-full">Xem danh sách hóa đơn</ButtonLink>
          </div>
        </Step>

        <Step n={3} title="Thu tiền" icon={Wallet} done={c.count > 0 && c.outstanding === 0}>
          <div className="space-y-1.5">
            <Row label="Phải thu" value={formatVND(c.receivable)} />
            <Row label="Đã thu" value={formatVND(c.collected)} className="text-emerald-700" />
            <Row label="Còn nợ" value={formatVND(c.outstanding)} className={c.outstanding > 0 ? "text-red-600" : undefined} />
            <Row label="Tỷ lệ thu" value={percent(c.rate)} />
            <Row label="Số phòng còn nợ" value={c.debtRooms} className={c.debtRooms > 0 ? "text-red-600" : undefined} />
          </div>
          <ProgressBar value={c.rate} tone="green" />
          <div className="mt-auto">
            <ButtonLink href={`/invoices?${qs}&status=unpaid`} variant="secondary" className="w-full">Danh sách còn nợ</ButtonLink>
          </div>
        </Step>
      </div>

      <Card className="mt-6">
        <CardHeader
          title={<span className="flex items-center gap-2"><AlertCircle className="size-4 text-red-500" /> Công nợ quá hạn</span>}
          description={`Mọi kỳ · ${o.building.name} · hạn trước ${formatDate(today)}`}
          actions={overdue.count > 0 ? <Link href={`/invoices?buildingId=${buildingId}&status=overdue`} className="text-sm text-brand-700 hover:underline">Xem tất cả ({overdue.count})</Link> : undefined}
        />
        {overdue.rows.length === 0 ? (
          <EmptyState title="Không có công nợ quá hạn" description="Tất cả hóa đơn đến hạn đã được thu đủ." />
        ) : (
          <>
            <div className="hidden sm:block">
              <Table>
                <THead>
                  <TR><TH>Phòng</TH><TH>Khách</TH><TH>Kỳ</TH><TH>Hạn</TH><TH className="text-right">Còn nợ</TH><TH>Trạng thái</TH></TR>
                </THead>
                <TBody>
                  {overdue.rows.map((r) => (
                    <TR key={r.id} className="bg-red-50/40">
                      <TD><Link href={`/invoices/${r.id}`} className="font-medium text-brand-700 hover:underline">{r.roomCode}</Link></TD>
                      <TD className="max-w-48 truncate">{r.tenantName ?? "—"}</TD>
                      <TD>{periodLabel(r.period)}</TD>
                      <TD className="font-medium text-red-600">{formatDate(r.dueDate)}</TD>
                      <TD className="text-right font-semibold tabular-nums text-red-600">{formatVND(remainingOf(r))}</TD>
                      <TD><InvoiceStatusBadge inv={r} today={today} /></TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
            <ul className="divide-y divide-slate-100 sm:hidden">
              {overdue.rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/invoices/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900">Phòng {r.roomCode} · {periodLabel(r.period)}</p>
                      <p className="truncate text-xs text-slate-500">{r.tenantName ?? "—"} · hạn {formatDate(r.dueDate)}</p>
                    </div>
                    <p className="shrink-0 font-semibold tabular-nums text-red-600">{formatVND(remainingOf(r))}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </>
  );
}
