import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Pencil, Plus, Rows3 } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { BANKS, PROPERTY_TYPES } from "@/core/labels";
import { ROOM_STATUSES, type RoomStatus } from "@/db/schema/core";
import { buildingSectionsFor } from "@/modules/registry";
import { PageHeader, EmptyState, InfoList } from "@/components/ui/Page";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { ButtonLink } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { getBuilding, listBuildingRooms } from "@/modules/properties/queries";
import { countStatuses, oldAreaText } from "@/modules/properties/logic";
import { RoomMap } from "@/modules/properties/components/RoomMap";
import { OccupancyBar } from "@/modules/properties/components/OccupancyBar";

export const metadata = { title: "Chi tiết tòa nhà" };

export default async function BuildingDetailPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission("building.view");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const building = await getBuilding(user, id);
  if (!building) notFound();

  const canSeeRooms = can(user, "room.view");
  const canManageRooms = can(user, "room.manage");
  const rooms = canSeeRooms ? await listBuildingRooms(user, building.id) : [];
  const counts = countStatuses(rooms);
  const sections = buildingSectionsFor(user);
  const initialStatus = typeof sp.status === "string" && (ROOM_STATUSES as readonly string[]).includes(sp.status)
    ? (sp.status as RoomStatus)
    : "all";
  const bank = BANKS.find((b) => b.bin === building.bankBin);
  const oldArea = oldAreaText(building);

  const roomActions = canManageRooms && (
    <>
      <ButtonLink href={`/buildings/${building.id}/rooms/new?bulk=1`} variant="secondary" size="sm">
        <Rows3 className="size-4" /> Tạo nhanh nhiều phòng
      </ButtonLink>
      <ButtonLink href={`/buildings/${building.id}/rooms/new`} size="sm">
        <Plus className="size-4" /> Thêm phòng
      </ButtonLink>
    </>
  );

  return (
    <>
      <PageHeader
        back={{ href: "/buildings", label: "Tòa nhà & Phòng" }}
        title={<span className="inline-flex flex-wrap items-center gap-2">{building.name} <Badge tone="teal">{building.code}</Badge></span>}
        description={`${building.investorName} · ${PROPERTY_TYPES[building.propertyType] ?? building.propertyType}`}
        actions={can(user, "building.manage") && (
          <ButtonLink href={`/buildings/${building.id}/edit`} variant="secondary">
            <Pencil className="size-4" /> Sửa tòa
          </ButtonLink>
        )}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Thông tin tòa nhà" />
          <CardBody>
            <InfoList
              items={[
                { label: "Địa chỉ", value: building.address },
                { label: "Phường/xã (mới)", value: building.wardNew ?? "—" },
                { label: "Khu vực cũ", value: oldArea ?? "—" },
                { label: "Khu vực thị trường", value: building.marketZone ?? "—" },
                { label: "Số tầng", value: building.floors },
                {
                  label: "Quản lý tòa",
                  value: building.managerName || building.managerPhone ? (
                    <>
                      {building.managerName ?? ""}
                      {building.managerPhone && (
                        <> · <a href={`tel:${building.managerPhone}`} className="text-brand-700 hover:underline">{building.managerPhone}</a></>
                      )}
                    </>
                  ) : "—",
                },
                { label: "Chốt chỉ số / hạn thanh toán", value: `Ngày ${building.billingDay} / ngày ${building.dueDay} hàng tháng` },
                { label: "Tiền phòng lẻ ngày", value: building.prorateRent ? "Có — tính theo số ngày ở" : "Không — tính tròn tháng" },
                {
                  label: "Tài khoản nhận tiền",
                  value: bank || building.bankAccountNo ? (
                    <span className="block">
                      {bank?.name ?? "—"} · <span className="tabular-nums">{building.bankAccountNo ?? "—"}</span>
                      {building.bankAccountName && <span className="block text-xs font-normal text-slate-500">{building.bankAccountName}</span>}
                    </span>
                  ) : <span className="text-amber-700">Chưa cấu hình</span>,
                },
                ...(building.note ? [{ label: "Ghi chú", value: <span className="whitespace-pre-line font-normal">{building.note}</span> }] : []),
              ]}
            />
          </CardBody>
        </Card>
        {canSeeRooms && (
          <Card>
            <CardHeader title="Tình trạng phòng" />
            <CardBody>
              <OccupancyBar counts={counts} />
            </CardBody>
          </Card>
        )}
      </div>

      {canSeeRooms && (
        <Card className="mt-4">
          <CardHeader
            title="Sơ đồ phòng"
            description={rooms.length ? `${rooms.length} phòng · chạm vào phòng để xem chi tiết` : undefined}
            actions={rooms.length > 0 && roomActions}
          />
          <CardBody>
            {rooms.length === 0 ? (
              <EmptyState
                title="Tòa này chưa có phòng"
                description={canManageRooms ? "Dùng “Tạo nhanh nhiều phòng” để nạp cả tòa trong một lần (vd tầng 1–5, mỗi tầng 6 phòng)." : undefined}
                action={roomActions && <div className="flex flex-wrap justify-center gap-2">{roomActions}</div>}
              />
            ) : (
              <RoomMap key={initialStatus} rooms={rooms} initialStatus={initialStatus} />
            )}
          </CardBody>
        </Card>
      )}

      {sections.length > 0 && (
        <div className="mt-4 space-y-4">
          {sections.map((s) => (
            <Card key={s.id}>
              <CardHeader title={s.title} />
              <CardBody>
                <Suspense fallback={<p className="text-sm text-slate-400">Đang tải...</p>}>
                  <s.Component buildingId={building.id} user={user} />
                </Suspense>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
