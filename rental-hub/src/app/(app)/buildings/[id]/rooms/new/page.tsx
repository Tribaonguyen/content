import { notFound } from "next/navigation";
import { requirePermission } from "@/core/auth/session";
import { PageHeader, TabLinks } from "@/components/ui/Page";
import { getBuilding, listRoomCodes } from "@/modules/properties/queries";
import { RoomForm } from "@/modules/properties/components/RoomForm";
import { BulkRoomsForm } from "@/modules/properties/components/BulkRoomsForm";

export const metadata = { title: "Thêm phòng" };

export default async function NewRoomPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission("room.manage");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const building = await getBuilding(user, id);
  if (!building) notFound();
  const bulk = sp.bulk === "1";
  const base = `/buildings/${building.id}/rooms/new`;
  const buildingHref = `/buildings/${building.id}`;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={bulk ? "Tạo nhanh nhiều phòng" : "Thêm phòng"}
        description={`${building.name} (${building.code})`}
        back={{ href: buildingHref, label: building.name }}
      />
      <TabLinks
        items={[
          { href: base, label: "Một phòng", active: !bulk },
          { href: `${base}?bulk=1`, label: "Nhiều phòng theo tầng", active: bulk },
        ]}
      />
      {bulk ? (
        <BulkRoomsForm
          buildingId={building.id}
          existingCodes={await listRoomCodes(user, building.id)}
          defaults={{ floorFrom: "1", floorTo: String(Math.max(1, building.floors)), perFloor: "5", startNumber: "1", roomType: building.propertyType === "nha_tro" ? "phong_tro" : "studio", maxOccupants: "2" }}
          buildingHref={buildingHref}
        />
      ) : (
        <RoomForm
          mode="create"
          buildingId={building.id}
          defaults={{ floor: "1", roomType: building.propertyType === "nha_tro" ? "phong_tro" : "studio", maxOccupants: "2" }}
          cancelHref={buildingHref}
        />
      )}
    </div>
  );
}
