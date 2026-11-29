import type { ModuleManifest } from "@/core/modules";
import { RoomSalesSection, SalesMonthWidget } from "./components/sections";

/** Module SALE PHÒNG — sở hữu: /sales/**, /s/[token] (trang công khai gửi khách) */
const manifest: ModuleManifest = {
  id: "sales",
  name: "Sale phòng",
  description: "Kho phòng bán, khách tiềm năng, gợi ý phòng, link gửi khách, lịch xem, giữ chỗ, chốt & hoa hồng",
  nav: [
    { href: "/sales", label: "Sale phòng", icon: "handshake", permission: "sales.view", order: 15, mobile: true },
    { href: "/sales/inventory", label: "Kho phòng bán", icon: "store", permission: "sales.view", order: 16 },
    { href: "/sales/deals", label: "Chốt & hoa hồng", icon: "wallet", permission: "deal.view", order: 17 },
  ],
  roomSections: [
    { id: "sales.room-feedback", title: "Sale & phản hồi khách", order: 25, permission: "sales.view", Component: RoomSalesSection },
  ],
  buildingSections: [],
  dashboardWidgets: [
    { id: "sales.month", title: "Sale tháng này", order: 15, permission: "sales.view", Component: SalesMonthWidget },
  ],
};
export default manifest;
