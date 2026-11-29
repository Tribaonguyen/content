import { notFound } from "next/navigation";
import { requirePermission } from "@/core/auth/session";
import { PageHeader, EmptyState } from "@/components/ui/Page";
import { Card } from "@/components/ui/Card";
import { isUuid, toVNLocalInput } from "@/modules/logbook/logic";
import {
  getRoomBrief, listAssigneesByBuilding, listRoomsByBuilding, listScopedBuildings,
} from "@/modules/logbook/queries";
import { LogEntryForm } from "@/modules/logbook/components/LogEntryForm";

export const metadata = { title: "Ghi nhật ký" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

export default async function NewLogEntryPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("logbook.write");
  const sp = await props.searchParams;
  let buildingId = first(sp.buildingId);
  const roomId = first(sp.roomId);
  if ((buildingId && !isUuid(buildingId)) || (roomId && !isUuid(roomId))) notFound();

  // Phòng truyền vào phải trong phạm vi; tòa lấy theo phòng
  if (roomId) {
    const room = await getRoomBrief(user, roomId);
    if (!room) notFound();
    buildingId = room.buildingId;
  }
  const buildings = await listScopedBuildings(user);
  if (buildingId && !buildings.some((b) => b.id === buildingId)) notFound();

  const back = roomId ? `/logbook?roomId=${roomId}` : buildingId ? `/logbook?buildingId=${buildingId}` : "/logbook";

  if (buildings.length === 0) {
    return (
      <>
        <PageHeader title="Ghi nhật ký" back={{ href: "/logbook", label: "Nhật ký" }} />
        <Card>
          <EmptyState title="Bạn chưa được phân quyền tòa nhà nào" description="Liên hệ quản trị để được cấp phạm vi tòa nhà trước khi ghi nhật ký." />
        </Card>
      </>
    );
  }

  const [roomsByBuilding, assigneesByBuilding] = await Promise.all([
    listRoomsByBuilding(user, buildings.map((b) => b.id)),
    listAssigneesByBuilding(buildings),
  ]);

  return (
    <>
      <div className="mx-auto max-w-2xl">
        <PageHeader
          title="Ghi nhật ký"
          description="Sự cố, bảo trì, kiểm tra, PCCC, vệ sinh — chụp ảnh hiện trường ngay trên điện thoại."
          back={{ href: back, label: "Nhật ký" }}
        />
      </div>
      <LogEntryForm
        buildings={buildings.map(({ id, code, name }) => ({ id, code, name }))}
        roomsByBuilding={roomsByBuilding}
        assigneesByBuilding={assigneesByBuilding}
        defaults={{ buildingId, roomId, occurredAt: toVNLocalInput(new Date()) }}
        cancelHref={back}
      />
    </>
  );
}
