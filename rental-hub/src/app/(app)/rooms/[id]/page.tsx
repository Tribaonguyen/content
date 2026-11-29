import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FileSignature, NotebookPen, Pencil } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { ROOM_STATUS, ROOM_TYPES } from "@/core/labels";
import { formatDate, formatDateTime, formatNumber, formatVND } from "@/core/format";
import { roomSectionsFor } from "@/modules/registry";
import { PageHeader, InfoList } from "@/components/ui/Page";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, LabelBadge } from "@/components/ui/Badge";
import { getRoomDetail } from "@/modules/properties/queries";
import { describeFeatures, floorName } from "@/modules/properties/logic";
import { RoomStatusForm } from "@/modules/properties/components/RoomStatusForm";

export const metadata = { title: "Hồ sơ phòng" };

export default async function RoomDetailPage(props: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("room.view");
  const { id } = await props.params;
  const detail = await getRoomDetail(user, id);
  if (!detail) notFound();
  const { room, building, investorName, activeContractId } = detail;

  const canManage = can(user, "room.manage");
  const canContract = can(user, "contract.manage") && !activeContractId && (room.status === "vacant" || room.status === "maintenance");
  const canLog = can(user, "logbook.write");
  const features = describeFeatures(room.features);
  const sections = roomSectionsFor(user);

  return (
    <>
      <PageHeader
        back={{ href: `/buildings/${building.id}`, label: `${building.name} (${building.code})` }}
        title={<span className="inline-flex flex-wrap items-center gap-2">Phòng {room.code} <LabelBadge map={ROOM_STATUS} value={room.status} /></span>}
        description={`${ROOM_TYPES[room.roomType] ?? room.roomType} · ${floorName(room.floor)} · ${formatVND(room.listPrice)}/tháng`}
        actions={
          <>
            {canManage && (
              <ButtonLink href={`/rooms/${room.id}/edit`} variant="secondary"><Pencil className="size-4" /> Sửa phòng</ButtonLink>
            )}
            {canLog && (
              <ButtonLink href={`/logbook/new?buildingId=${building.id}&roomId=${room.id}`} variant="secondary">
                <NotebookPen className="size-4" /> Ghi nhật ký
              </ButtonLink>
            )}
            {canContract && (
              <ButtonLink href={`/contracts/new?roomId=${room.id}`}><FileSignature className="size-4" /> Lập hợp đồng</ButtonLink>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Thông tin phòng" />
          <CardBody className="space-y-5">
            <InfoList
              items={[
                {
                  label: "Tòa nhà",
                  value: <Link href={`/buildings/${building.id}`} className="text-brand-700 hover:underline">{building.name} ({building.code})</Link>,
                },
                { label: "Chủ đầu tư", value: investorName },
                { label: "Trạng thái", value: <LabelBadge map={ROOM_STATUS} value={room.status} /> },
                ...(room.status === "notice" ? [{ label: "Ngày trống dự kiến", value: formatDate(room.availableFrom) }] : []),
                { label: "Loại phòng", value: ROOM_TYPES[room.roomType] ?? room.roomType },
                { label: "Tầng", value: floorName(room.floor) },
                { label: "Diện tích", value: room.areaM2 !== null ? `${formatNumber(room.areaM2)} m²` : "—" },
                { label: "Số người tối đa", value: `${room.maxOccupants} người` },
                { label: "Giá niêm yết", value: <span className="tabular-nums">{formatVND(room.listPrice)} / tháng</span> },
                ...(canManage
                  ? [{
                      label: "Giá sàn (nội bộ)",
                      value: <span className="tabular-nums text-amber-800">{room.floorPrice !== null ? formatVND(room.floorPrice) : "Chưa đặt"}</span>,
                    }]
                  : []),
                { label: "Tiền cọc mặc định", value: <span className="tabular-nums">{formatVND(room.depositAmount)}</span> },
                { label: "Cập nhật lần cuối", value: <span className="font-normal text-slate-600">{formatDateTime(room.updatedAt)}</span> },
              ]}
            />
            <div>
              <p className="mb-1.5 text-xs text-slate-500">Đặc điểm</p>
              {features.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {features.map((f) => (
                    <Badge key={f.key} tone="gray" className="py-1">
                      <span className="text-slate-500">{f.label}:</span> {f.value}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">Chưa khai báo đặc điểm.</p>
              )}
            </div>
            {room.note && (
              <div>
                <p className="mb-1 text-xs text-slate-500">Ghi chú</p>
                <p className="whitespace-pre-line text-sm text-slate-800">{room.note}</p>
              </div>
            )}
          </CardBody>
        </Card>

        {canManage && (
          <Card className="self-start">
            <CardHeader title="Khóa / mở khóa bảo trì" />
            <CardBody>
              <RoomStatusForm roomId={room.id} status={room.status} hasActiveContract={!!activeContractId} />
            </CardBody>
          </Card>
        )}
      </div>

      {sections.length > 0 && (
        <div className="mt-4 space-y-4">
          {sections.map((s) => (
            <Card key={s.id}>
              <CardHeader title={s.title} />
              <CardBody>
                <Suspense fallback={<p className="text-sm text-slate-400">Đang tải...</p>}>
                  <s.Component roomId={room.id} buildingId={building.id} user={user} />
                </Suspense>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
