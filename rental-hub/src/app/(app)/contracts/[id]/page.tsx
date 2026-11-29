import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, DoorOpen, LogOut, Receipt, Phone, Info } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { CONTRACT_STATUS, DEPOSIT_STATUS, INVOICE_STATUS, SERVICE_KIND, TEMP_RESIDENCE } from "@/core/labels";
import { addDays, addMonths, formatDate, formatVND, periodLabel, todayISO } from "@/core/format";
import { PageHeader, EmptyState, InfoList } from "@/components/ui/Page";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, LabelBadge } from "@/components/ui/Badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { getContractDetail, listBuildingTenantOptions } from "@/modules/customers/queries";
import { estimateServiceAmount } from "@/modules/customers/logic";
import { DaysLeftBadge, MaskedHint, NoticeBadge } from "@/modules/customers/components/bits";
import {
  AddMemberForm, CancelNoticeForm, ExtendForm, NoticeForm, OccupantsForm, RemoveMemberButton, ServicesForm,
} from "@/modules/customers/components/ContractActions";

export const metadata = { title: "Chi tiết hợp đồng" };

function ActionPanel({ title, description, children, open }: { title: string; description?: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details className="group rounded-lg border border-slate-200 bg-white open:shadow-sm" open={open}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-slate-800 hover:bg-slate-50">
        <span>{title}{description && <span className="block text-xs font-normal text-slate-500">{description}</span>}</span>
        <span className="text-slate-400 transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="border-t border-slate-100 px-4 py-3">{children}</div>
    </details>
  );
}

export default async function ContractDetailPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission("contract.view");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const today = todayISO();
  const d = await getContractDetail(user, id, today);
  if (!d) notFound();
  const { contract: c, room, building } = d;
  const active = c.status === "active";
  const canManage = can(user, "contract.manage") && active;
  const canTenant = can(user, "tenant.view");
  const tenantOptions = canManage ? await listBuildingTenantOptions(user, c.buildingId) : [];
  const memberIds = d.members.map((m) => m.tenantId);
  const masked = d.members.some((m) => m.masked);
  const billingHref = `/billing/readings?buildingId=${c.buildingId}&period=${(c.moveOutDate ?? today).slice(0, 7)}`;

  const svcOptions = [
    ...d.buildingServices.map((s) => ({ id: s.id, name: s.name, kind: s.kind, unit: s.unit, unitPrice: s.unitPrice })),
    ...d.services.filter((s) => !s.serviceActive).map((s) => ({ id: s.serviceId, name: s.name, kind: s.kind, unit: s.unit, unitPrice: s.buildingPrice, inactive: true })),
  ];
  const svcLines = svcOptions.map((o) => {
    const cur = d.services.find((s) => s.serviceId === o.id);
    return {
      serviceId: o.id,
      enabled: !!cur && cur.quantity > 0,
      quantity: String(cur && cur.quantity > 0 ? cur.quantity : 1),
      unitPrice: cur?.overridePrice != null ? String(cur.overridePrice) : "",
    };
  });
  const svcKey = d.services.map((s) => `${s.serviceId}:${s.quantity}:${s.overridePrice}`).join("|");
  const monthlyFixed = d.services.reduce((sum, s) => sum + (s.enabled ? estimateServiceAmount(s.kind, s.quantity, s.price) ?? 0 : 0), 0);

  return (
    <>
      <PageHeader
        back={{ href: "/contracts", label: "Hợp đồng" }}
        title={<span className="inline-flex flex-wrap items-center gap-2">{c.code} <LabelBadge map={CONTRACT_STATUS} value={c.status} /></span>}
        description={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <Link href={`/rooms/${room.id}`} className="font-medium text-slate-700 hover:text-brand-700">{building.code} · Phòng {room.code}</Link>
            <span>· {building.name}</span>
            {active && <DaysLeftBadge days={d.daysLeft} />}
            {active && c.noticeDate && <NoticeBadge />}
          </span>
        }
        actions={canManage && (
          <ButtonLink href={`/contracts/${c.id}/checkout`} variant="danger"><LogOut className="size-4" /> Trả phòng & quyết toán</ButtonLink>
        )}
      />

      {sp.created && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          Đã lập hợp đồng {c.code}. Phòng {room.code} chuyển “{c.startDate > today ? "Đã cọc / giữ chỗ" : "Đang ở"}”.
        </div>
      )}
      {c.status === "ended" && c.moveOutDate && (sp.ended || c.moveOutDate >= addDays(today, -45)) && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            {sp.ended ? "Đã trả phòng & quyết toán cọc. " : ""}
            Nhớ lập hóa đơn cuối (tiền phòng lẻ ngày + điện nước tới ngày trả {formatDate(c.moveOutDate)}) tại{" "}
            <Link href={billingHref} className="font-medium underline">Chỉ số & hóa đơn {periodLabel(c.moveOutDate.slice(0, 7))}</Link>.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Thông tin hợp đồng" />
            <CardBody>
              <InfoList items={[
                { label: "Khách đứng tên", value: d.primary ? (canTenant ? <Link href={`/tenants/${d.primary.tenantId}`} className="text-brand-700 hover:underline">{d.primary.fullName}</Link> : d.primary.fullName) : "—" },
                { label: "Số điện thoại", value: d.primary?.phone ? (d.primary.masked ? d.primary.phone : <a href={`tel:${d.primary.phone}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline"><Phone className="size-3.5" /> {d.primary.phone}</a>) : "—" },
                { label: "Phòng", value: <Link href={`/rooms/${room.id}`} className="inline-flex items-center gap-1 hover:text-brand-700"><DoorOpen className="size-4" /> {building.code} · {room.code}</Link> },
                { label: "Thời hạn", value: `${formatDate(c.startDate)} → ${formatDate(c.endDate)}${c.termMonths ? ` (${c.termMonths} tháng)` : ""}` },
                { label: "Tiền phòng", value: <span className="text-base font-semibold">{formatVND(c.rentAmount)}<span className="text-sm font-normal text-slate-500">/tháng</span></span> },
                { label: "Tiền cọc", value: <span className="inline-flex flex-wrap items-center gap-1.5">{formatVND(c.depositAmount)} <LabelBadge map={DEPOSIT_STATUS} value={c.depositStatus} /></span> },
                { label: "Số người ở", value: `${c.occupants} người (tối đa ${room.maxOccupants})` },
                { label: "Dịch vụ cố định / tháng", value: formatVND(monthlyFixed) },
                ...(c.noticeDate ? [{ label: "Khách báo trả", value: `${formatDate(c.noticeDate)}${active && room.status === "notice" && room.availableFrom ? ` · dự kiến trả ${formatDate(room.availableFrom)}` : ""}` }] : []),
                ...(c.moveOutDate ? [{ label: "Ngày trả phòng thực tế", value: formatDate(c.moveOutDate) }] : []),
                { label: "Ngày lập", value: formatDate(c.createdAt) },
              ]} />
              {c.note && <p className="mt-4 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{c.note}</p>}
            </CardBody>
          </Card>

          {c.status !== "active" && c.settlementNote && (
            <Card>
              <CardHeader title="Quyết toán cọc" />
              <CardBody>
                <InfoList items={[
                  { label: "Tiền cọc", value: formatVND(c.depositAmount) },
                  { label: "Tổng khấu trừ", value: formatVND(c.depositDeduction) },
                  { label: "Hoàn cho khách", value: <span className="font-semibold text-emerald-700">{formatVND(c.depositRefundAmount)}</span> },
                  { label: "Khách còn nợ", value: (c.depositDeduction ?? 0) > c.depositAmount ? <span className="font-semibold text-red-600">{formatVND((c.depositDeduction ?? 0) - c.depositAmount)}</span> : "—" },
                ]} />
                <pre className="mt-4 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-sm text-slate-700">{c.settlementNote}</pre>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="Dịch vụ theo hợp đồng" description="Giá hiệu lực = giá riêng của HĐ (nếu có) hoặc giá tòa." />
            {d.services.length === 0 ? (
              <EmptyState title="Chưa áp dụng dịch vụ nào" />
            ) : (
              <Table>
                <THead><TR><TH>Dịch vụ</TH><TH>Số lượng</TH><TH className="text-right">Đơn giá</TH><TH className="text-right">Dự kiến/tháng</TH></TR></THead>
                <TBody>
                  {d.services.map((s) => (
                    <TR key={s.serviceId} className={s.enabled ? undefined : "opacity-60"}>
                      <TD>
                        <p className="font-medium text-slate-800">{s.name}</p>
                        <p className="text-xs text-slate-500">{SERVICE_KIND[s.kind]}</p>
                      </TD>
                      <TD className="whitespace-nowrap">
                        {!s.enabled ? <Badge>Ngưng</Badge> : s.kind === "metered" ? "Theo chỉ số" : `${s.quantity} ${s.unit}`}
                      </TD>
                      <TD className="whitespace-nowrap text-right tabular-nums">
                        {formatVND(s.price)}/{s.unit}
                        {s.overridePrice != null && <p><Badge tone="purple">Giá riêng · tòa {formatVND(s.buildingPrice)}</Badge></p>}
                      </TD>
                      <TD className="text-right tabular-nums">
                        {s.enabled ? (estimateServiceAmount(s.kind, s.quantity, s.price) === null ? "—" : formatVND(estimateServiceAmount(s.kind, s.quantity, s.price))) : "—"}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>

          <Card>
            <CardHeader title="Người ở" description={masked ? <MaskedHint /> : `${d.members.length} người có hồ sơ · khai ${c.occupants} người ở`} />
            <ul className="divide-y divide-slate-100">
              {d.members.map((m) => (
                <li key={m.tenantId} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">
                      {canTenant ? <Link href={`/tenants/${m.tenantId}`} className="hover:text-brand-700">{m.fullName}</Link> : m.fullName}
                      {m.role === "primary" && <Badge tone="blue" className="ml-2">Đứng tên</Badge>}
                    </p>
                    <p className="text-sm text-slate-500">{[m.phone, m.idNumber ? `CCCD ${m.idNumber}` : null].filter(Boolean).join(" · ") || "—"}</p>
                    <LabelBadge map={TEMP_RESIDENCE} value={m.tempResidenceStatus} className="mt-1" />
                  </div>
                  {canManage && m.role !== "primary" && <RemoveMemberButton contractId={c.id} tenantId={m.tenantId} name={m.fullName} />}
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-4">
          {canManage && (
            <Card>
              <CardHeader title="Thao tác" />
              <CardBody className="space-y-2">
                {c.noticeDate ? (
                  <ActionPanel title="Hủy báo trả phòng" description={`Khách đã báo ngày ${formatDate(c.noticeDate)}`}>
                    <CancelNoticeForm contractId={c.id} />
                  </ActionPanel>
                ) : (
                  <ActionPanel title="Báo trả phòng" description="Khách báo sẽ dọn đi">
                    <NoticeForm contractId={c.id} today={today} defaultMoveOut={c.endDate && c.endDate > today ? c.endDate : addDays(today, 30)} />
                  </ActionPanel>
                )}
                <ActionPanel title="Gia hạn hợp đồng" description={`Hết hạn ${formatDate(c.endDate)}`}>
                  <ExtendForm contractId={c.id} currentEnd={c.endDate} currentRent={c.rentAmount}
                    suggestedEnd={addMonths(c.endDate && c.endDate > today ? c.endDate : today, 12)} />
                </ActionPanel>
                <ActionPanel title="Sửa dịch vụ" description="Số xe, bật/tắt dịch vụ, giá riêng">
                  <ServicesForm key={svcKey} contractId={c.id} options={svcOptions} initial={svcLines} occupants={c.occupants} />
                </ActionPanel>
                <ActionPanel title="Thêm người ở / số người">
                  <div className="space-y-4">
                    <OccupantsForm key={c.occupants} contractId={c.id} occupants={c.occupants} maxOccupants={room.maxOccupants} />
                    <hr className="border-slate-100" />
                    <AddMemberForm key={memberIds.join(",")} contractId={c.id} tenantOptions={tenantOptions} excludeIds={memberIds} />
                  </div>
                </ActionPanel>
                <ButtonLink href={`/contracts/${c.id}/checkout`} variant="danger" className="w-full"><LogOut className="size-4" /> Trả phòng & quyết toán</ButtonLink>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="Công nợ chưa thu" description={d.unpaid.length ? `${d.unpaid.length} hóa đơn` : undefined} />
            <CardBody>
              {d.unpaid.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="size-4" /> Không có hóa đơn chưa thu.</p>
              ) : (
                <ul className="space-y-2">
                  {d.unpaid.map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-2 text-sm">
                      <Link href={`/invoices/${i.id}`} className="inline-flex items-center gap-1.5 hover:text-brand-700">
                        <Receipt className="size-4 text-slate-400" /> {periodLabel(i.period)}
                      </Link>
                      <span className="flex items-center gap-2">
                        <LabelBadge map={INVOICE_STATUS} value={i.status} />
                        <b className="tabular-nums">{formatVND(i.outstanding)}</b>
                      </span>
                    </li>
                  ))}
                  <li className="flex justify-between border-t border-slate-100 pt-2 text-sm font-semibold">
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
