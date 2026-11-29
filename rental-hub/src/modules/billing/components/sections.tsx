/**
 * Các khối (Server Component) module Chỉ số & Hóa đơn ghép vào trang phòng / tòa / tổng quan.
 * Nền tảng đã bọc Card + tiêu đề; ở đây chỉ render nội dung và tự kiểm tra phạm vi.
 */
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { BuildingSectionProps, DashboardWidgetProps, RoomSectionProps } from "@/core/modules";
import { can } from "@/core/auth/session";
import { currentPeriod, formatDate, formatNumber, formatVND, periodLabel, todayISO } from "@/core/format";
import { SERVICE_KIND } from "@/core/labels";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Page";
import { cn } from "@/components/ui/cn";
import { getBillingOverview, getCollectionWidget, getRoomBilling, listServices } from "../queries";
import { remainingOf, shortPeriod } from "../logic";
import { InvoiceStatusBadge } from "./InvoiceStatus";
import { ProgressBar, percent } from "./MoneyBar";

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "good" | "bad" | "warn" }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-3 py-2">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={cn("truncate text-base font-semibold tabular-nums", tone === "good" ? "text-emerald-700" : tone === "bad" ? "text-red-600" : tone === "warn" ? "text-amber-700" : "text-slate-900")}>{value}</p>
    </div>
  );
}

/** Trang phòng: 6 hóa đơn gần nhất, tổng còn nợ, chỉ số điện gần nhất. */
export async function RoomBillingSection({ roomId, buildingId, user }: RoomSectionProps) {
  const data = await getRoomBilling(user, roomId, buildingId);
  if (!data) return <p className="text-sm text-slate-500">Không có quyền xem hóa đơn của phòng này.</p>;
  const today = todayISO();
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Tổng còn nợ" value={formatVND(data.debt.amount)} tone={data.debt.amount > 0 ? "bad" : "good"} />
        <Stat
          label={data.lastReading ? `${data.lastReading.serviceName} · ${shortPeriod(data.lastReading.period)}` : "Chỉ số điện gần nhất"}
          value={data.lastReading
            ? <>{formatNumber(data.lastReading.currentValue)} <span className="text-xs font-normal text-slate-500">({formatNumber(data.lastReading.currentValue - data.lastReading.previousValue)} {data.lastReading.unit})</span></>
            : "—"}
        />
      </div>
      {data.recent.length === 0 ? (
        <EmptyState title="Chưa có hóa đơn" description="Hóa đơn của phòng sẽ hiện ở đây sau khi lập." className="py-4" />
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.recent.map((inv) => (
            <li key={inv.id}>
              <Link href={`/invoices/${inv.id}`} className="flex items-center justify-between gap-3 py-2 hover:bg-slate-50">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{periodLabel(inv.period)}</p>
                  <p className="truncate text-xs text-slate-500">{inv.code}{inv.dueDate ? ` · hạn ${formatDate(inv.dueDate)}` : ""}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold tabular-nums">{formatVND(inv.total)}</p>
                  {remainingOf(inv) > 0 && inv.status !== "draft" && <p className="text-xs text-red-600 tabular-nums">Nợ {formatVND(remainingOf(inv))}</p>}
                  <InvoiceStatusBadge inv={inv} today={today} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href={`/invoices?roomId=${roomId}`} className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
        Tất cả hóa đơn của phòng <ArrowRight className="size-4" />
      </Link>
    </div>
  );
}

/** Trang tòa: bảng giá tóm tắt + tiến độ kỳ hiện tại. */
export async function BuildingBillingSection({ buildingId, user }: BuildingSectionProps) {
  const period = currentPeriod();
  const [svc, o] = await Promise.all([listServices(user, buildingId), getBillingOverview(user, buildingId, period)]);
  if (!svc || !o) return <p className="text-sm text-slate-500">Không có quyền xem dữ liệu thu tiền của tòa này.</p>;
  const active = svc.services.filter((s) => s.active);
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Bảng giá dịch vụ</p>
        {active.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có dịch vụ.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {active.map((s) => (
              <li key={s.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-slate-700" title={SERVICE_KIND[s.kind]}>{s.name}</span>
                <span className="shrink-0 font-medium tabular-nums text-slate-900">{formatVND(s.unitPrice)}<span className="text-xs font-normal text-slate-500">/{s.unit}</span></span>
              </li>
            ))}
          </ul>
        )}
        <Link href={`/billing/services?buildingId=${buildingId}`} className="mt-2 inline-block text-sm text-brand-700 hover:underline">Xem / sửa bảng giá</Link>
      </div>
      <div className="space-y-3">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Tiến độ {periodLabel(period)}</p>
        <div>
          <div className="mb-1 flex justify-between text-sm"><span className="text-slate-600">Ghi chỉ số</span><span className="font-medium tabular-nums">{o.readings.done}/{o.readings.total} phòng</span></div>
          <ProgressBar value={o.readings.total ? o.readings.done / o.readings.total : 0} />
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-slate-600">Hóa đơn</span>
          <span className="font-medium">{o.drafts} nháp · {o.issued} đã phát hành · {o.notInvoiced.length} chưa lập</span>
        </div>
        <div>
          <div className="mb-1 flex justify-between text-sm">
            <span className="text-slate-600">Đã thu</span>
            <span className="font-medium tabular-nums">{formatVND(o.collection.collected)} / {formatVND(o.collection.receivable)}</span>
          </div>
          <ProgressBar value={o.collection.rate} tone="green" />
        </div>
        <Link href={`/billing?buildingId=${buildingId}&period=${period}`} className={buttonClass("secondary", "sm")}>
          Mở Chỉ số & Hóa đơn <ArrowRight className="size-4" />
        </Link>
      </div>
    </div>
  );
}

/** Tổng quan: thu tiền kỳ gần nhất + công nợ quá hạn. */
export async function CollectionWidget({ user }: DashboardWidgetProps) {
  const w = await getCollectionWidget(user);
  if (!w.period || !w.summary) {
    return <EmptyState title="Chưa có hóa đơn đã phát hành" className="py-4" action={<Link href="/billing" className={buttonClass("secondary", "sm")}>Lập hóa đơn</Link>} />;
  }
  const s = w.summary;
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">Kỳ gần nhất: <b className="text-slate-900">{periodLabel(w.period)}</b> · {s.count} hóa đơn</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Phải thu" value={formatVND(s.receivable)} />
        <Stat label="Đã thu" value={formatVND(s.collected)} tone="good" />
        <Stat label="Còn nợ" value={formatVND(s.outstanding)} tone={s.outstanding > 0 ? "bad" : "good"} />
        <Stat label="Tỷ lệ thu" value={percent(s.rate)} tone={s.rate >= 0.9 ? "good" : s.rate >= 0.6 ? "warn" : "bad"} />
      </div>
      <ProgressBar value={s.rate} tone="green" />
      <Link
        href="/invoices?status=overdue"
        className={cn(
          "flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ring-1",
          w.overdue.count > 0 ? "bg-red-50 text-red-800 ring-red-200 hover:bg-red-100" : "bg-emerald-50 text-emerald-800 ring-emerald-200",
        )}
      >
        <span>{w.overdue.count > 0 ? <><b>{w.overdue.count}</b> hóa đơn quá hạn</> : "Không có hóa đơn quá hạn"}</span>
        {w.overdue.count > 0 && <b className="tabular-nums">{formatVND(w.overdue.amount)}</b>}
      </Link>
      <div className="flex flex-wrap gap-2">
        <Link href={`/invoices?period=${w.period}`} className={buttonClass("secondary", "sm")}>Hóa đơn {periodLabel(w.period).toLowerCase()}</Link>
        {can(user, "invoice.manage") && <Link href="/billing" className={buttonClass("ghost", "sm")}>Lập hóa đơn kỳ mới</Link>}
      </div>
    </div>
  );
}
