import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, DoorOpen } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { getInventoryItem } from "@/core/inventory";
import { formatDate, formatNumber, formatVND, todayISO } from "@/core/format";
import { PROPERTY_TYPES, ROOM_TYPES } from "@/core/labels";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoList, PageHeader } from "@/components/ui/Page";
import { ButtonLink } from "@/components/ui/Button";
import { getItemFeedback, leadBrief, leadOptions, myActiveCollections } from "@/modules/sales/queries";
import { defaultViewingInput, describeFeatures, formatTime, one, type SearchParamsLike } from "@/modules/sales/logic";
import { HoldBadge, PriceTag, SourceBadge, availabilityText } from "@/modules/sales/components/bits";
import { AddToCollectionForm, DealForm, HoldForm, ReleaseHoldButton, ViewingForm } from "@/modules/sales/components/ItemActions";
import { QuickShareButton } from "@/modules/sales/components/InventoryPicker";
import { ItemFeedbackView } from "@/modules/sales/components/feedback";

export const metadata = { title: "Chi tiết phòng bán" };

export default async function InventoryItemPage(props: { params: Promise<{ kind: string; id: string }>; searchParams: Promise<SearchParamsLike> }) {
  const user = await requirePermission("sales.view");
  const { kind, id } = await props.params;
  if (kind !== "room" && kind !== "listing") notFound();
  const item = await getInventoryItem(user, kind, id); // phòng nội bộ ngoài phạm vi → null
  if (!item) notFound();
  const sp = await props.searchParams;
  const today = todayISO();
  const ref = item.key;

  const canLead = can(user, "lead.manage");
  const canDeal = can(user, "deal.manage");
  const viewAll = can(user, "lead.view_all");
  const [fb, leads, collections, ctxLead] = await Promise.all([
    getItemFeedback(user, { kind: item.kind, id: item.id }),
    canLead || canDeal ? leadOptions(user) : Promise.resolve([]),
    canLead ? myActiveCollections(user) : Promise.resolve([]),
    leadBrief(user, one(sp.leadId)),
  ]);
  const features = describeFeatures(item.features);
  const myHold = item.hold && (item.hold.salesId === user.id || viewAll);
  const defaultAt = defaultViewingInput(new Date());

  return (
    <>
      <PageHeader
        back={ctxLead ? { href: `/sales/leads/${ctxLead.id}`, label: ctxLead.fullName } : { href: "/sales/inventory", label: "Kho phòng bán" }}
        title={item.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <SourceBadge kind={item.kind} label={item.sourceLabel} />
            <PriceTag price={item.price} />
            {item.hold && <HoldBadge salesName={item.hold.salesName} expiresAt={item.hold.expiresAt} mine={item.hold.salesId === user.id} />}
          </span>
        }
        actions={
          <>
            {canLead && <QuickShareButton refs={[ref]} leads={leads} defaultLeadId={ctxLead?.id} defaultTitle={item.title} />}
            {item.kind === "room" && can(user, "room.view") && (
              <ButtonLink href={`/rooms/${item.id}`} variant="secondary"><DoorOpen className="size-4" /> Trang phòng</ButtonLink>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Thông tin phòng" />
            <CardBody className="space-y-4">
              <InfoList
                items={[
                  { label: "Nguồn", value: item.sourceLabel },
                  { label: "Loại phòng", value: `${ROOM_TYPES[item.roomType] ?? item.roomType} · ${PROPERTY_TYPES[item.propertyType] ?? item.propertyType}` },
                  { label: "Diện tích", value: item.areaM2 != null ? `${formatNumber(item.areaM2)} m²` : "—" },
                  { label: "Giá thuê", value: <span className="tabular-nums">{formatVND(item.price)} / tháng</span> },
                  ...(viewAll && item.kind === "room"
                    ? [{ label: "Giá sàn (nội bộ)", value: <span className="tabular-nums text-amber-800">{item.floorPrice != null ? formatVND(item.floorPrice) : "Chưa đặt"}</span> }]
                    : []),
                  { label: "Tiền cọc", value: item.depositAmount != null ? <span className="tabular-nums">{formatVND(item.depositAmount)}{item.depositMonths ? ` (${formatNumber(item.depositMonths)} tháng)` : ""}</span> : "—" },
                  { label: "Ngày trống", value: availabilityText(item.availableFrom, today) },
                  { label: "Địa chỉ chính xác (nội bộ)", value: item.addressFull ?? "—" },
                  { label: "Khu vực", value: [item.addressApprox, item.marketZone].filter(Boolean).join(" · ") || "—" },
                  { label: "Người dẫn xem", value: item.contactNote ?? "—" },
                  { label: "Hoa hồng", value: <span className="text-amber-800">{item.commissionText ?? "—"}{item.commissionEstimate != null ? ` · ~${formatVND(item.commissionEstimate)}` : ""}</span> },
                  { label: "Phí dịch vụ", value: item.serviceFeeNote ?? "—" },
                  {
                    label: "Ảnh",
                    value: item.photosUrl
                      ? <a href={item.photosUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">Mở album <ExternalLink className="size-3.5" /></a>
                      : "—",
                  },
                ]}
              />
              {features.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {features.map((f) => <span key={f} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{f}</span>)}
                </div>
              )}
              {item.salesNote && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Chính sách sale</p>
                  <p className="mt-0.5 whitespace-pre-line">{item.salesNote}</p>
                </div>
              )}
              {item.note && <p className="whitespace-pre-line text-sm text-slate-600">Ghi chú: {item.note}</p>}
              <p className="text-xs text-slate-400">Cập nhật {formatDate(item.updatedAt)}</p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Phản hồi khách về phòng này" description="Lý do từ chối giúp quản lý sửa phòng / chỉnh giá." />
            <CardBody><ItemFeedbackView fb={fb} userId={user.id} /></CardBody>
          </Card>
        </div>

        <div className="space-y-4">
          {canLead && (
            <Card>
              <CardHeader title="Giữ chỗ" />
              <CardBody>
                {item.hold ? (
                  <div className="space-y-2 text-sm">
                    <p>{item.hold.salesId === user.id ? "Bạn" : item.hold.salesName} đang giữ đến <b>{formatTime(item.hold.expiresAt)}</b> ({formatDate(item.hold.expiresAt)}).</p>
                    {item.hold.leadId && <p><Link href={`/sales/leads/${item.hold.leadId}`} className="text-brand-700 hover:underline">Xem khách được giữ</Link></p>}
                    {myHold && <ReleaseHoldButton holdId={item.hold.id} />}
                  </div>
                ) : (
                  <HoldForm itemRef={ref} leads={leads} defaultLeadId={ctxLead?.id} />
                )}
              </CardBody>
            </Card>
          )}
          {canLead && (
            <Card>
              <CardHeader title="Hẹn xem" />
              <CardBody>
                {ctxLead ? <ViewingForm itemRef={ref} leadId={ctxLead.id} defaultAt={defaultAt} /> : <ViewingForm itemRef={ref} leads={leads} defaultAt={defaultAt} />}
              </CardBody>
            </Card>
          )}
          {canLead && (
            <Card>
              <CardHeader title="Thêm vào bộ sưu tập" />
              <CardBody>
                <AddToCollectionForm itemRef={ref} collections={collections.filter((c) => c.items < 10).map((c) => ({ id: c.id, label: `${c.title}${c.leadName ? ` · ${c.leadName}` : ""} (${c.items})` }))} />
              </CardBody>
            </Card>
          )}
          {canDeal && (
            <Card>
              <CardHeader title="Ghi nhận chốt" />
              <CardBody>
                <DealForm
                  items={[{ ref, label: item.title, price: item.price, deposit: item.depositAmount, commissionPct: item.commissionPct, isRoom: item.kind === "room" }]}
                  leads={leads}
                  leadId={ctxLead?.id}
                  canContract={can(user, "contract.manage")}
                />
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
