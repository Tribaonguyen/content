import Link from "next/link";
import { notFound } from "next/navigation";
import { Receipt, CheckCircle2 } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { CONTRACT_STATUS, INVOICE_STATUS } from "@/core/labels";
import { formatDate, formatVND, periodLabel, todayISO } from "@/core/format";
import { PageHeader, EmptyState, InfoList } from "@/components/ui/Page";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { ButtonLink } from "@/components/ui/Button";
import { LabelBadge } from "@/components/ui/Badge";
import { getContractDetail } from "@/modules/customers/queries";
import { CheckoutForm } from "@/modules/customers/components/CheckoutForm";

export const metadata = { title: "Trả phòng & quyết toán" };

export default async function CheckoutPage(props: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("contract.manage");
  const { id } = await props.params;
  const today = todayISO();
  const d = await getContractDetail(user, id, today);
  if (!d) notFound();
  const { contract: c, room, building } = d;
  const back = { href: `/contracts/${c.id}`, label: c.code };

  if (c.status !== "active") {
    return (
      <>
        <PageHeader back={back} title="Trả phòng & quyết toán" />
        <Card>
          <EmptyState title={`Hợp đồng ${CONTRACT_STATUS[c.status].label.toLowerCase()}`}
            description="Hợp đồng này không còn hiệu lực nên không thể trả phòng thêm lần nữa."
            action={<ButtonLink href={`/contracts/${c.id}`} variant="secondary">Xem hợp đồng</ButtonLink>} />
        </Card>
      </>
    );
  }

  const expected = room.status === "notice" && room.availableFrom && room.availableFrom < today ? room.availableFrom : today;
  const defaultMoveOut = expected < c.startDate ? c.startDate : expected;

  return (
    <>
      <PageHeader
        back={back}
        title={`Trả phòng ${building.code} · ${room.code}`}
        description={`Hợp đồng ${c.code} · ${d.primary?.fullName ?? ""}`}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <CheckoutForm
            contractId={c.id}
            buildingId={c.buildingId}
            deposit={c.depositAmount}
            unpaidTotal={d.unpaidTotal}
            defaultMoveOut={defaultMoveOut}
            startDate={c.startDate}
          />
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Tóm tắt hợp đồng" />
            <CardBody>
              <InfoList className="sm:grid-cols-1" items={[
                { label: "Khách đứng tên", value: d.primary?.fullName ?? "—" },
                { label: "Thời hạn", value: `${formatDate(c.startDate)} → ${formatDate(c.endDate)}` },
                { label: "Tiền phòng", value: formatVND(c.rentAmount) },
                { label: "Tiền cọc", value: formatVND(c.depositAmount) },
                { label: "Khách báo trả", value: c.noticeDate ? `${formatDate(c.noticeDate)}${room.availableFrom ? ` · dự kiến ${formatDate(room.availableFrom)}` : ""}` : "Chưa báo" },
              ]} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Công nợ chưa thu" />
            <CardBody>
              {d.unpaid.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="size-4" /> Không có hóa đơn chưa thu.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {d.unpaid.map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-2">
                      <Link href={`/invoices/${i.id}`} className="inline-flex items-center gap-1.5 hover:text-brand-700">
                        <Receipt className="size-4 text-slate-400" /> {periodLabel(i.period)}
                      </Link>
                      <span className="flex items-center gap-2">
                        <LabelBadge map={INVOICE_STATUS} value={i.status} />
                        <span className="text-right tabular-nums">
                          <b>{formatVND(i.outstanding)}</b>
                          <span className="block text-xs text-slate-500">/{formatVND(i.total)}</span>
                        </span>
                      </span>
                    </li>
                  ))}
                  <li className="flex justify-between border-t border-slate-100 pt-2 font-semibold">
                    <span>Tổng còn nợ</span><span className="tabular-nums text-red-600">{formatVND(d.unpaidTotal)}</span>
                  </li>
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
