import type { ModuleManifest } from "@/core/modules";
import { OccupancyWidget } from "./components/OccupancyWidget";

/** Module TÒA NHÀ & PHÒNG — sở hữu: /buildings/**, /rooms/** */
const manifest: ModuleManifest = {
  id: "properties",
  name: "Tòa nhà & Phòng",
  description: "Danh mục tòa nhà, phòng, sơ đồ trạng thái phòng",
  nav: [
    { href: "/buildings", label: "Tòa nhà & Phòng", icon: "building", permission: "building.view", order: 10, mobile: true },
  ],
  roomSections: [],
  buildingSections: [],
  dashboardWidgets: [
    { id: "properties.occupancy", title: "Tình trạng phòng", order: 10, permission: "room.view", width: "full", Component: OccupancyWidget },
  ],
};
export default manifest;
