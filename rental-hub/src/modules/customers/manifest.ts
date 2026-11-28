import type { ModuleManifest } from "@/core/modules";

/** Module KHÁCH HÀNG & HỢP ĐỒNG — sở hữu: /tenants/**, /contracts/** */
const manifest: ModuleManifest = {
  id: "customers",
  name: "Khách hàng & Hợp đồng",
  description: "Hồ sơ khách thuê, hợp đồng, nhận phòng, trả phòng, quyết toán cọc",
  nav: [
    { href: "/tenants", label: "Khách thuê", icon: "users", permission: "tenant.view", order: 20, mobile: true },
    { href: "/contracts", label: "Hợp đồng", icon: "contract", permission: "contract.view", order: 21 },
  ],
  roomSections: [],
  buildingSections: [],
  dashboardWidgets: [],
};
export default manifest;
