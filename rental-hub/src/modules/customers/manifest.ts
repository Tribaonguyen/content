import type { ModuleManifest } from "@/core/modules";
import { BuildingAttentionSection, DashboardAttentionWidget, RoomContractsSection } from "./components/sections";

/** Module KHÁCH HÀNG & HỢP ĐỒNG — sở hữu: /tenants/**, /contracts/** */
const manifest: ModuleManifest = {
  id: "customers",
  name: "Khách hàng & Hợp đồng",
  description: "Hồ sơ khách thuê, hợp đồng, nhận phòng, trả phòng, quyết toán cọc",
  nav: [
    { href: "/tenants", label: "Khách thuê", icon: "users", permission: "tenant.view", order: 20, mobile: true },
    { href: "/contracts", label: "Hợp đồng", icon: "contract", permission: "contract.view", order: 21 },
  ],
  roomSections: [
    { id: "customers.room-contract", title: "Hợp đồng & khách đang ở", order: 20, permission: "contract.view", Component: RoomContractsSection },
  ],
  buildingSections: [
    { id: "customers.building-attention", title: "Hợp đồng cần chú ý", order: 30, permission: "contract.view", Component: BuildingAttentionSection },
  ],
  dashboardWidgets: [
    { id: "customers.dashboard-attention", title: "Hợp đồng cần chú ý", order: 30, permission: "contract.view", Component: DashboardAttentionWidget },
  ],
};
export default manifest;
