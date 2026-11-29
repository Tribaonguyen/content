import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { requirePermission, can } from "@/core/auth/session";
import { formatDate, formatDateTime, formatVND } from "@/core/format";
import { IMPORT_SOURCE, ROOM_TYPES } from "@/core/labels";
import { Badge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoList, PageHeader } from "@/components/ui/Page";
import { isUuid } from "@/modules/sources/logic";
import { getListing, listingDistricts, listingZones } from "@/modules/sources/queries";
import { ListingForm } from "@/modules/sources/components/ListingForm";
import { FeatureChips, ListingStatusBadge } from "@/modules/sources/components/badges";
import { QuickStatus } from "@/modules/sources/components/ListingQuickEdit";

export const metadata = { title: "Tin phòng nguồn ngoài" };

export default async function ListingPage(props: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("source.manage");
  const { id } = await props.params;
  if (!isUuid(id)) notFound();
  const data = await getListing(user, id);
  if (!data) notFound();
  const { listing: l, partner, lastBatch } = data;
  const [districts, zones] = await Promise.all([listingDistricts(user), listingZones(user)]);
  const raw = Object.entries((l.rawData ?? {}) as Record<string, unknown>).filter(([k]) => k !== "_dong");

  return (
    <>
      <PageHeader
        title={<>{l.externalCode ?? "(không mã)"} · {ROOM_TYPES[l.roomType] ?? l.roomType}</>}
        back={{ href: `/sources/partners/${partner.id}`, label: partner.name }}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <ListingStatusBadge status={l.status} />
            {partner.archivedAt && <Badge tone="red">Đối tác đã lưu trữ</Badge>}
            <span>{l.address ?? l.buildingName ?? "—"}</span>
          </span>
        }
        actions={
          can(user, "sales.view") && (l.status === "available" || l.status === "soon") && !partner.archivedAt
            ? <Link href={`/sales/inventory/listing/${l.id}`} className={buttonClass("secondary", "sm")}>Xem trong kho bán</Link>
            : undefined
        }
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader title="Sửa tin" description="Khóa chống trùng giữ nguyên → lần nhập sau từ sheet vẫn cập nhật đúng tin này." />
            <CardBody>
              <ListingForm
                districts={districts}
                zones={zones}
                initial={{
                  id: l.id, externalCode: l.externalCode, buildingName: l.buildingName, address: l.address, wardNew: l.wardNew, wardOld: l.wardOld,
                  districtOld: l.districtOld, marketZone: l.marketZone, propertyType: l.propertyType, roomType: l.roomType, areaM2: l.areaM2,
                  price: l.price, priceNote: l.priceNote, depositMonths: l.depositMonths, serviceFeeNote: l.serviceFeeNote, status: l.status,
                  availableFrom: l.availableFrom, features: l.features ?? {}, commissionText: l.commissionText, commissionPct: l.commissionPct,
                  photosUrl: l.photosUrl, contactNote: l.contactNote, note: l.note,
                }}
              />
            </CardBody>
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Tóm tắt" actions={<QuickStatus listingId={l.id} status={l.status} />} />
            <CardBody className="space-y-3">
              <p className="text-2xl font-bold tabular-nums text-slate-900">{formatVND(l.price)}<span className="text-sm font-normal text-slate-500">/tháng</span></p>
              <FeatureChips features={l.features} />
              <InfoList
                className="sm:grid-cols-1"
                items={[
                  { label: "Quận · phường", value: [l.districtOld, l.wardNew ?? l.wardOld].filter(Boolean).join(" · ") || "—" },
                  { label: "Trống từ", value: l.availableFrom ? formatDate(l.availableFrom) : l.status === "available" ? "Ngay" : "—" },
                  { label: "Hoa hồng", value: l.commissionText ?? (partner.defaultCommissionText ? `${partner.defaultCommissionText} (mặc định đối tác)` : "—") },
                  { label: "Ảnh / video", value: l.photosUrl ? <a href={l.photosUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">Mở link <ExternalLink className="size-3.5" /></a> : "—" },
                  { label: "Lần cuối có trong file", value: formatDateTime(l.lastSeenAt) },
                  {
                    label: "Lần nhập gần nhất",
                    value: lastBatch ? <Link href={`/sources/import/${lastBatch.id}`} className="text-brand-700 hover:underline">{IMPORT_SOURCE[lastBatch.sourceType] ?? lastBatch.sourceType} · {formatDateTime(lastBatch.committedAt)}</Link> : "Tạo tay / dữ liệu mẫu",
                  },
                  { label: "Khóa chống trùng", value: <code className="text-xs text-slate-500">{l.dedupeKey}</code> },
                ]}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Dòng gốc trong file" description="Dữ liệu nguyên văn ở lần nhập gần nhất." />
            <CardBody>
              {raw.length === 0 ? (
                <p className="text-sm text-slate-500">Không có dữ liệu gốc (tin tạo từ dữ liệu mẫu).</p>
              ) : (
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  {raw.map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-slate-500">{k}</dt>
                      <dd className="whitespace-pre-line break-words text-slate-800">{String(v)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
