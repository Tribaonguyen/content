import type { ModuleManifest } from "@/core/modules";
import { SourcesWidget } from "./components/SourcesWidget";

/** Module NGUỒN NHÀ NGOÀI & THỊ TRƯỜNG — sở hữu: /sources/**, /market */
const manifest: ModuleManifest = {
  id: "sources",
  name: "Nguồn nhà ngoài & Thị trường",
  description: "Đối tác nguồn nhà, nhập dữ liệu từ Google Sheet/Excel, chuẩn hóa tự động, bảng giá thị trường",
  nav: [
    { href: "/sources", label: "Nguồn nhà ngoài", icon: "database", permission: "source.manage", order: 18 },
    { href: "/market", label: "Giá thị trường", icon: "chart", permission: "market.view", order: 19 },
  ],
  roomSections: [],
  buildingSections: [],
  dashboardWidgets: [
    { id: "sources.overview", title: "Nguồn nhà ngoài", order: 25, permission: "source.manage", Component: SourcesWidget },
  ],
};
export default manifest;
