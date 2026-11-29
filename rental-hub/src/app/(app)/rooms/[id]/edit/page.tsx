import { notFound } from "next/navigation";
import { requirePermission } from "@/core/auth/session";
import { PageHeader } from "@/components/ui/Page";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { LabelBadge } from "@/components/ui/Badge";
import { ROOM_STATUS } from "@/core/labels";
import { getRoomDetail } from "@/modules/properties/queries";
import { roomFormValues } from "@/modules/properties/form-values";
import { RoomForm } from "@/modules/properties/components/RoomForm";
import { RoomStatusForm } from "@/modules/properties/components/RoomStatusForm";

export const metadata = { title: "Sửa phòng" };

export default async function EditRoomPage(props: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("room.manage");
  const { id } = await props.params;
  const detail = await getRoomDetail(user, id);
  if (!detail) notFound();
  const { room, building, activeContractId } = detail;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        title={`Sửa phòng ${room.code}`}
        description={`${building.name} (${building.code})`}
        back={{ href: `/rooms/${room.id}`, label: `Phòng ${room.code}` }}
      />
      <Card>
        <CardHeader
          title="Trạng thái phòng"
          description="Đổi thủ công chỉ áp dụng cho khóa/mở khóa bảo trì. Các trạng thái khác cập nhật tự động theo hợp đồng."
          actions={<LabelBadge map={ROOM_STATUS} value={room.status} />}
        />
        <CardBody>
          <RoomStatusForm roomId={room.id} status={room.status} hasActiveContract={!!activeContractId} />
        </CardBody>
      </Card>
      <RoomForm mode="edit" roomId={room.id} defaults={roomFormValues(room)} cancelHref={`/rooms/${room.id}`} />
    </div>
  );
}
