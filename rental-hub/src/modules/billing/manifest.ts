import type { ModuleManifest } from "@/core/modules";

/** Module CHỈ SỐ & HÓA ĐƠN — sở hữu: /billing/**, /invoices/** */
const manifest: ModuleManifest = {
  id: "billing",
  name: "Chỉ số & Hóa đơn",
  description: "Bảng giá dịch vụ, ghi chỉ số điện nước, lập & in hóa đơn, thu tiền",
  nav: [
    { href: "/billing", label: "Chỉ số & Hóa đơn", icon: "invoice", permission: "invoice.view", order: 30, mobile: true },
  ],
  roomSections: [],
  buildingSections: [],
  dashboardWidgets: [],
};
export default manifest;
