import type { ModuleManifest } from "@/core/modules";

/** Module ẢNH (agent media sẽ hoàn thiện): ảnh phòng/tòa, tải từ điện thoại, nhập từ Google Drive. */
const manifest: ModuleManifest = {
  id: "media",
  name: "Hình ảnh",
  description: "Ảnh phòng & tòa: tải lên từ điện thoại (tự nén), nhập từ thư mục Google Drive",
  nav: [],
  roomSections: [],
  buildingSections: [],
};
export default manifest;
