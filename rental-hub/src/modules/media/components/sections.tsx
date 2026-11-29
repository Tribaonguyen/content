import { can } from "@/core/auth/session";
import { canAccessBuilding } from "@/core/scope";
import type { BuildingSectionProps, RoomSectionProps } from "@/core/modules";
import type { SessionUser } from "@/core/auth/session";
import { listEntityPhotos } from "../service";
import type { PhotoEntity } from "../logic";
import { PhotoManager } from "./PhotoManager";

async function PhotoSection({ entity, id, buildingId, user }: { entity: PhotoEntity; id: string; buildingId: string; user: SessionUser }) {
  if (!(await canAccessBuilding(user, buildingId))) return null;
  let data: Awaited<ReturnType<typeof listEntityPhotos>>;
  try {
    data = await listEntityPhotos(user, entity, id);
  } catch {
    return null;
  }
  const canManage = can(user, entity === "room" ? "room.manage" : "building.manage");
  return (
    <PhotoManager
      entity={entity}
      entityId={id}
      noun={entity === "room" ? "phòng" : "tòa nhà"}
      canManage={canManage}
      folderUrl={canManage ? data.ctx.photoFolderUrl : null}
      photos={data.photos.map((p) => ({ id: p.id, url: p.url, thumbUrl: p.thumbUrl, caption: p.caption, fileName: p.fileName, storage: p.storage }))}
    />
  );
}

/** Khối "Ảnh phòng" (đầu trang /rooms/[id]). */
export async function RoomPhotosSection({ roomId, buildingId, user }: RoomSectionProps) {
  return PhotoSection({ entity: "room", id: roomId, buildingId, user });
}

/** Khối "Ảnh tòa nhà" (đầu trang /buildings/[id]). */
export async function BuildingPhotosSection({ buildingId, user }: BuildingSectionProps) {
  return PhotoSection({ entity: "building", id: buildingId, buildingId, user });
}
