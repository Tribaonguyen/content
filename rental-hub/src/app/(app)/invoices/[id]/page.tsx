import Link from "next/link";
import { notFound } from "next/navigation";
import { Ban, FileClock, Printer, Send } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { formatDate, formatDateTime, formatNumber, formatVND, periodLabel, todayISO } from "@/core/format";
import { BANKS, PAYMENT_METHODS } from "@/core/labels";
import { buttonClass } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, InfoList, PageHeader } from "@/components/ui/Page";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { cn } from "@/components/ui/cn";
import { getInvoiceDetail } from "@/modules/billing/queries";
import { issueInvoiceAction } from "@/modules/billing/actions";
import { buildReminderMessage, lineDetail, numberToVietnameseWords, remainingOf } from "@/modules/billing/logic";
import { InvoiceStatusBadge } from "@/modules/billing/components/InvoiceStatus";
import { ActionButton } from "@/modules/billing/components/ActionButton";
import { PaymentForm } from "@/modules/billing/components/PaymentForm";
import { AddLineForm } from "@/modules/billing/components/AddLineForm";
import { VoidInvoiceForm } from "@/modules/billing/components/VoidInvoiceForm";
import { CopyReminderButton } from "@/modules/billing/components/CopyReminderButton";

export const metadata = { title: "Chi tiết hóa đơn" };

const KIND_LABEL: Record<string, string> = { rent: "Tiền phòng", service: "Dịch vụ", other: "Phụ thu", discount: "Giảm trừ" };

export default async function InvoiceDetailPage(props: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("invoice.view");
  const { id } = await props.params;
  const d = await getInvoiceDetail(user, id);
  if (!d) notFound();
  const { invoice: inv, building, room, contract, items, payments } = d;
  const today = todayISO();
  const remaining = remainingOf(inv);
  const isDraft = inv.status === "draft";
  const isVoid = inv.status === "void";
  const isOpen = inv.status === "issued" || inv.status === "partially_paid";
  const canManage = can(user, "invoice.manage");
  const canPay = can(user, "payment.record");
  const bankName = building.bankBin ? BANKS.find((b) => b.bin === building.bankBin)?.name ?? `Ngân hàng BIN ${building.bankBin}` : null;
  const reminder = buildReminderMessage({
    buildingName: building.name,
    roomCode: room?.code ?? "",
    period: inv.period,
    tenantName: contract?.tenantName,
    lines: items,
    total: inv.total,
    paidAmount: inv.paidAmount,
    dueDate: inv.dueDate,
    code: inv.code,
    bank: building.bankAccountNo && bankName ? { name: bankName, accountNo: building.bankAccountNo, accountName: building.bankAccountName } : null,
  });

  return (
    <>
      <PageHeader
        back={{ href: `/invoices?buildingId=${inv.buildingId}&period=${inv.period}`, label: "Danh sách hóa đơn" }}
        title={<span className="flex flex-wrap items-center gap-2">{inv.code} <InvoiceStatusBadge inv={inv} today={today} /></span>}
        description={`${building.name} · Phòng ${room?.code ?? "—"} · ${periodLabel(inv.period)}`}
        actions={
          <Link href={`/print/invoices/${inv.id}`} target="_blank" className={buttonClass("secondary", "sm")}>
            <Printer className="size-4" /> In hóa đơn
          </Link>
        }
      />

      {isVoid && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <Ban className="mt-0.5 size-4 shrink-0" />
          <span>Hóa đơn đã hủy{inv.voidReason ? <> — lý do: <b>{inv.voidReason}</b></> : ""}. Không còn giá trị thu tiền.</span>
        </div>
      )}
      {isDraft && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <FileClock className="mt-0.5 size-4 shrink-0" />
          <span>Hóa đơn <b>nháp</b> — chưa gửi khách. Có thể thêm phụ thu / giảm trừ hoặc hủy nháp trước khi phát hành.</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Thông tin" />
            <CardBody>
              <InfoList
                items={[
                  { label: "Tòa nhà", value: `${building.code} · ${building.name}` },
                  { label: "Phòng", value: room ? <Link href={`/rooms/${room.id}`} className="text-brand-700 hover:underline">{room.code}</Link> : "—" },
                  { label: "Khách thuê", value: contract?.tenantName ?? "—" },
                  { label: "Hợp đồng", value: contract ? <Link href={`/contracts/${contract.id}`} className="text-brand-700 hover:underline">{contract.code}</Link> : "—" },
                  { label: "Kỳ", value: periodLabel(inv.period) },
                  { label: "Ngày phát hành", value: formatDate(inv.issueDate) },
                  { label: "Hạn thanh toán", value: <span className={cn(inv.dueDate && inv.dueDate < today && remaining > 0 && isOpen && "text-red-600")}>{formatDate(inv.dueDate)}</span> },
                  { label: "Người lập", value: `${d.createdByName ?? "—"} · ${formatDateTime(inv.createdAt)}` },
                ]}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Chi tiết các khoản" />
            <div className="hidden sm:block">
              <Table>
                <THead>
                  <TR><TH>Nội dung</TH><TH className="text-right">SL</TH><TH className="text-right">Đơn giá</TH><TH className="text-right">Thành tiền</TH></TR>
                </THead>
                <TBody>
                  {items.map((it) => {
                    const detail = lineDetail(it);
                    return (
                      <TR key={it.id}>
                        <TD>
                          <p className={cn("font-medium text-slate-900", it.kind === "discount" && "text-emerald-700")}>{it.description}</p>
                          <p className="text-xs text-slate-500">{it.kind !== "rent" && it.kind !== "service" ? KIND_LABEL[it.kind] : null}{detail}</p>
                        </TD>
                        <TD className="text-right tabular-nums">{formatNumber(it.quantity)} <span className="text-xs text-slate-400">{it.unit}</span></TD>
                        <TD className="text-right tabular-nums">{formatVND(it.unitPrice)}</TD>
                        <TD className={cn("text-right font-semibold tabular-nums", it.amount < 0 && "text-emerald-700")}>{formatVND(it.amount)}</TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </div>
            <ul className="divide-y divide-slate-100 sm:hidden">
              {items.map((it) => (
                <li key={it.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{it.description}</p>
                    <p className="text-xs text-slate-500">{lineDetail(it) || (it.kind !== "rent" ? KIND_LABEL[it.kind] : "")}</p>
                  </div>
                  <p className={cn("shrink-0 text-sm font-semibold tabular-nums", it.amount < 0 && "text-emerald-700")}>{formatVND(it.amount)}</p>
                </li>
              ))}
            </ul>
            <CardBody className="border-t border-slate-100 bg-slate-50/60">
              <dl className="ml-auto max-w-sm space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-slate-500">Tạm tính</dt><dd className="tabular-nums">{formatVND(inv.subtotal)}</dd></div>
                {inv.discount > 0 && <div className="flex justify-between"><dt className="text-slate-500">Giảm trừ</dt><dd className="tabular-nums text-emerald-700">−{formatVND(inv.discount)}</dd></div>}
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-base"><dt className="font-semibold">Tổng cộng</dt><dd className="font-bold tabular-nums">{formatVND(inv.total)}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Đã thu</dt><dd className="tabular-nums text-emerald-700">{formatVND(inv.paidAmount)}</dd></div>
                {!isVoid && !isDraft && (
                  <div className="flex justify-between"><dt className="font-medium">Còn nợ</dt><dd className={cn("font-bold tabular-nums", remaining > 0 ? "text-red-600" : "text-emerald-700")}>{formatVND(remaining)}</dd></div>
                )}
              </dl>
              <p className="mt-2 text-right text-xs italic text-slate-500">Bằng chữ: {numberToVietnameseWords(inv.total)}</p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={`Phiếu thu (${payments.length})`} />
            {payments.length === 0 ? (
              <EmptyState title="Chưa có phiếu thu" className="py-6" />
            ) : (
              <ul className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5">
                    <div className="min-w-0 text-sm">
                      <p className="font-medium text-slate-900">{formatDate(p.paidAt)} · {PAYMENT_METHODS[p.method] ?? p.method}</p>
                      <p className="text-xs text-slate-500">
                        {p.reference ? `Mã GD ${p.reference} · ` : ""}Ghi bởi {p.recordedByName ?? "—"} lúc {formatDateTime(p.createdAt)}
                        {p.note ? ` · ${p.note}` : ""}
                      </p>
                    </div>
                    <p className={cn("shrink-0 font-semibold tabular-nums", p.amount < 0 ? "text-red-600" : "text-emerald-700")}>{formatVND(p.amount)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          {isDraft && canManage && (
            <Card>
              <CardHeader title="Phát hành" description="Gửi khách: hạn thanh toán theo ngày quy định của tòa." />
              <CardBody>
                <ActionButton
                  action={issueInvoiceAction}
                  fields={{ invoiceId: inv.id }}
                  variant="success"
                  block
                  pendingText="Đang phát hành..."
                  confirmText={`Phát hành hóa đơn ${inv.code}? Sau khi phát hành không sửa được.`}
                >
                  <Send className="size-4" /> Phát hành hóa đơn
                </ActionButton>
              </CardBody>
            </Card>
          )}

          {isOpen && canPay && remaining > 0 && (
            <Card>
              <CardHeader title="Ghi nhận thu tiền" />
              <CardBody><PaymentForm invoiceId={inv.id} remaining={remaining} today={today} /></CardBody>
            </Card>
          )}

          {!isVoid && !isDraft && (
            <Card>
              <CardHeader title="Nhắc phí" description={remaining > 0 ? "Gửi qua Zalo cho khách" : "Hóa đơn đã thu đủ"} />
              <CardBody className="space-y-3">
                <CopyReminderButton text={reminder} block />
                <Link href={`/print/invoices/${inv.id}`} target="_blank" className={buttonClass("ghost", "md", "w-full")}>
                  <Printer className="size-4" /> In hóa đơn / mã QR
                </Link>
              </CardBody>
            </Card>
          )}

          {isDraft && canManage && (
            <Card>
              <CardHeader title="Phụ thu / giảm trừ" />
              <CardBody><AddLineForm invoiceId={inv.id} /></CardBody>
            </Card>
          )}

          {canManage && (isDraft || (isOpen && payments.length === 0)) && (
            <Card>
              <CardHeader
                title={isDraft ? "Hủy nháp" : "Hủy hóa đơn"}
                description={isDraft ? "Hủy nháp rồi lập lại ở trang Chỉ số & Hóa đơn." : "Chỉ hủy được khi chưa có phiếu thu. Hủy xong lập lại hóa đơn mới."}
              />
              <CardBody><VoidInvoiceForm invoiceId={inv.id} code={inv.code} draft={isDraft} /></CardBody>
            </Card>
          )}
          {canManage && isOpen && payments.length > 0 && (
            <p className="px-1 text-xs text-slate-500">Hóa đơn đã có phiếu thu nên không thể hủy. Sai sót cần lập phiếu điều chỉnh.</p>
          )}
        </div>
      </div>
    </>
  );
}
