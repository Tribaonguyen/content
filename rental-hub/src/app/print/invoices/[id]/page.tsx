import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { formatDate, formatNumber, formatVND, periodLabel, todayISO } from "@/core/format";
import { BANKS } from "@/core/labels";
import { buttonClass } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { getInvoiceDetail } from "@/modules/billing/queries";
import { buildVietQRPayload, lineDetail, numberToVietnameseWords, remainingOf, sanitizeTransferContent } from "@/modules/billing/logic";
import { first, type SearchParams } from "@/modules/billing/params";
import { PrintButton } from "@/modules/billing/components/PrintButton";

export const metadata = { title: "In hóa đơn" };

/** Trang in hóa đơn (ngoài khung app): khổ A5 mặc định, ?size=a4 cho A4. */
export default async function PrintInvoicePage(props: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("invoice.view");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const d = await getInvoiceDetail(user, id);
  if (!d) notFound();
  const { invoice: inv, building, room, contract, items } = d;
  const size = first(sp.size) === "a4" ? "A4" : "A5";
  const remaining = remainingOf(inv);
  const payable = (inv.status === "issued" || inv.status === "partially_paid") && remaining > 0;
  const bank = building.bankBin ? BANKS.find((b) => b.bin === building.bankBin) : undefined;
  const transferContent = sanitizeTransferContent(inv.code);

  let qrSvg: string | null = null;
  if (payable && building.bankBin && building.bankAccountNo) {
    try {
      const payload = buildVietQRPayload({ bin: building.bankBin, accountNo: building.bankAccountNo, amount: remaining, addInfo: transferContent });
      qrSvg = await QRCode.toString(payload, { type: "svg", errorCorrectionLevel: "M", margin: 1, color: { dark: "#0f172a", light: "#ffffff" } });
    } catch {
      qrSvg = null; // STK/BIN cấu hình sai → không hiện QR, vẫn in thông tin ngân hàng
    }
  }

  return (
    <div className="min-h-dvh bg-slate-200 py-4 print:bg-white print:py-0">
      <style>{`@page { size: ${size} portrait; margin: 8mm; } @media print { html, body { background: #fff !important; } }`}</style>

      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2 px-4">
        <Link href={`/invoices/${inv.id}`} className={buttonClass("ghost", "sm")}><ArrowLeft className="size-4" /> Quay lại</Link>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm">
            <Link href={`/print/invoices/${inv.id}`} className={cn("rounded-md px-3 py-1", size === "A5" ? "bg-slate-900 text-white" : "text-slate-600")}>A5</Link>
            <Link href={`/print/invoices/${inv.id}?size=a4`} className={cn("rounded-md px-3 py-1", size === "A4" ? "bg-slate-900 text-white" : "text-slate-600")}>A4</Link>
          </div>
          <PrintButton />
        </div>
      </div>

      <article
        className={cn(
          "relative mx-auto bg-white text-slate-900 shadow-lg print:mx-0 print:max-w-none print:shadow-none",
          size === "A5" ? "max-w-[148mm] p-[8mm] text-[11px]" : "max-w-[210mm] p-[12mm] text-[13px]",
          "print:p-0",
        )}
      >
        {(inv.status === "void" || inv.status === "draft" || inv.status === "paid") && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden" aria-hidden>
            <span className={cn(
              "-rotate-12 rounded-xl border-4 px-6 py-2 text-4xl font-black uppercase tracking-widest opacity-20",
              inv.status === "paid" ? "border-emerald-600 text-emerald-600" : "border-red-600 text-red-600",
            )}>
              {inv.status === "void" ? "Đã hủy" : inv.status === "draft" ? "Nháp" : "Đã thanh toán"}
            </span>
          </div>
        )}

        <header className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
          <div className="min-w-0">
            <p className="text-[1.35em] font-bold uppercase leading-tight">{building.name}</p>
            <p className="mt-0.5 text-slate-600">{building.address}</p>
            {building.managerName && (
              <p className="text-slate-600">Quản lý: {building.managerName}{building.managerPhone ? ` · ${building.managerPhone}` : ""}</p>
            )}
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[1.5em] font-black uppercase leading-tight tracking-wide">Hóa đơn</p>
            <p className="font-semibold">{periodLabel(inv.period)}</p>
            <p className="font-mono text-slate-600">{inv.code}</p>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-x-4 gap-y-1 py-3">
          <p><span className="text-slate-500">Phòng: </span><b>{room?.code ?? "—"}</b></p>
          <p><span className="text-slate-500">Ngày lập: </span>{formatDate(inv.issueDate ?? todayISO())}</p>
          <p className="truncate"><span className="text-slate-500">Khách thuê: </span><b>{contract?.tenantName ?? "—"}</b></p>
          <p><span className="text-slate-500">Hạn thanh toán: </span><b>{formatDate(inv.dueDate)}</b></p>
        </section>

        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-slate-900 text-left">
              <th className="w-6 py-1.5 pr-1 font-semibold">#</th>
              <th className="py-1.5 pr-2 font-semibold">Nội dung</th>
              <th className="py-1.5 pr-2 text-right font-semibold">SL</th>
              <th className="py-1.5 pr-2 text-right font-semibold">Đơn giá</th>
              <th className="py-1.5 text-right font-semibold">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => {
              const detail = lineDetail(it);
              return (
                <tr key={it.id} className="break-inside-avoid border-b border-slate-200 align-top">
                  <td className="py-1.5 pr-1 text-slate-500">{i + 1}</td>
                  <td className="py-1.5 pr-2">
                    <p className="font-medium">{it.description}</p>
                    {detail && it.kind === "service" && typeof it.meta?.previous === "number" && <p className="text-[0.9em] text-slate-600">Chỉ số: {detail}</p>}
                    {detail && it.kind === "rent" && <p className="text-[0.9em] text-slate-600">{detail}</p>}
                  </td>
                  <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums">{formatNumber(it.quantity)} {it.unit ?? ""}</td>
                  <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums">{formatVND(it.unitPrice, false)}</td>
                  <td className="whitespace-nowrap py-1.5 text-right font-semibold tabular-nums">{formatVND(it.amount, false)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <section className="mt-2 flex justify-end">
          <dl className="w-full max-w-[60%] space-y-0.5">
            {inv.discount > 0 && (
              <>
                <div className="flex justify-between"><dt>Tạm tính</dt><dd className="tabular-nums">{formatVND(inv.subtotal)}</dd></div>
                <div className="flex justify-between"><dt>Giảm trừ</dt><dd className="tabular-nums">−{formatVND(inv.discount)}</dd></div>
              </>
            )}
            <div className="flex justify-between border-t border-slate-900 pt-1 text-[1.2em] font-bold"><dt>TỔNG CỘNG</dt><dd className="tabular-nums">{formatVND(inv.total)}</dd></div>
            {inv.paidAmount > 0 && (
              <>
                <div className="flex justify-between"><dt>Đã thanh toán</dt><dd className="tabular-nums">{formatVND(inv.paidAmount)}</dd></div>
                <div className="flex justify-between font-bold"><dt>Còn phải trả</dt><dd className="tabular-nums">{formatVND(remaining)}</dd></div>
              </>
            )}
          </dl>
        </section>
        <p className="mt-1 text-right italic">{inv.paidAmount > 0 ? "Còn phải trả bằng chữ" : "Bằng chữ"}: <b>{numberToVietnameseWords(inv.paidAmount > 0 ? remaining : inv.total)}</b></p>

        {building.bankAccountNo && inv.status !== "void" && (
          <section className="mt-4 flex break-inside-avoid items-center gap-4 rounded-lg border border-slate-300 p-3">
            {qrSvg && (
              <div className="shrink-0 text-center">
                <div className={cn(size === "A5" ? "size-[34mm]" : "size-[42mm]", "[&>svg]:h-full [&>svg]:w-full")} dangerouslySetInnerHTML={{ __html: qrSvg }} />
                <p className="mt-0.5 text-[0.85em] font-semibold">Quét VietQR để thanh toán</p>
              </div>
            )}
            <dl className="min-w-0 space-y-0.5">
              <p className="mb-1 font-bold uppercase">Thông tin chuyển khoản</p>
              <div><dt className="inline text-slate-500">Ngân hàng: </dt><dd className="inline font-semibold">{bank?.name ?? (building.bankBin ? `BIN ${building.bankBin}` : "—")}</dd></div>
              <div><dt className="inline text-slate-500">Số tài khoản: </dt><dd className="inline font-mono font-semibold">{building.bankAccountNo}</dd></div>
              {building.bankAccountName && <div><dt className="inline text-slate-500">Chủ tài khoản: </dt><dd className="inline font-semibold">{building.bankAccountName}</dd></div>}
              {payable && <div><dt className="inline text-slate-500">Số tiền: </dt><dd className="inline font-semibold">{formatVND(remaining)}</dd></div>}
              <div><dt className="inline text-slate-500">Nội dung CK: </dt><dd className="inline font-mono font-bold">{transferContent}</dd></div>
            </dl>
          </section>
        )}

        <footer className="mt-4 flex items-end justify-between gap-4 text-[0.9em] text-slate-600">
          <p>Vui lòng thanh toán trước ngày <b className="text-slate-900">{formatDate(inv.dueDate)}</b>. Xin cảm ơn!</p>
          <p className="shrink-0 text-right">In lúc {formatDate(todayISO())}</p>
        </footer>
      </article>
    </div>
  );
}
