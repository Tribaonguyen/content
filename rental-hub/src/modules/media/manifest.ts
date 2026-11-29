import type { ModuleManifest } from "@/core/modules";
import { BuildingPhotosSection, RoomPhotosSection } from "./components/sections";

/** Module ẢNH: ảnh phòng/tòa, tải từ điện thoại (tự nén), nhập từ thư mục Google Drive. Sở hữu: src/modules/media/** */
const manifest: ModuleManifest = {
  id: "media",
  name: "Hình ảnh",
  description: "Ảnh phòng & tòa: tải lên từ điện thoại (tự nén), nhập từ thư mục Google Drive",
  nav: [],
  roomSections: [
    { id: "media.room", title: "Ảnh phòng", order: 1, permission: "room.view", Component: RoomPhotosSection },
  ],
  buildingSections: [
    { id: "media.building", title: "Ảnh tòa nhà", order: 1, permission: "building.view", Component: BuildingPhotosSection },
  ],
};
export default manifest;
