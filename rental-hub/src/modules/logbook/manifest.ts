import type { ModuleManifest } from "@/core/modules";
import { BuildingLogSection, IncidentsWidget, RoomLogSection } from "./components/sections";

/** Module NHẬT KÝ TÒA NHÀ & PHÒNG — sở hữu: /logbook/** */
const manifest: ModuleManifest = {
  id: "logbook",
  name: "Nhật ký vận hành",
  description: "Sự cố, bảo trì, kiểm tra, PCCC, vệ sinh và nhật ký tự động của tòa nhà/phòng",
  nav: [
    { href: "/logbook", label: "Nhật ký", icon: "logbook", permission: "logbook.view", order: 40, mobile: true },
  ],
  roomSections: [
    { id: "logbook.room", title: "Nhật ký phòng", order: 40, permission: "logbook.view", Component: RoomLogSection },
  ],
  buildingSections: [
    { id: "logbook.building", title: "Nhật ký tòa nhà", order: 40, permission: "logbook.view", Component: BuildingLogSection },
  ],
  dashboardWidgets: [
    { id: "logbook.incidents", title: "Sự cố cần xử lý", order: 40, permission: "logbook.view", Component: IncidentsWidget },
  ],
};
export default manifest;
