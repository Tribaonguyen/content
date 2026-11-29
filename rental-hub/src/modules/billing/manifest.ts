import type { ModuleManifest } from "@/core/modules";
import { BuildingBillingSection, CollectionWidget, RoomBillingSection } from "./components/sections";

/** Module CHỈ SỐ & HÓA ĐƠN — sở hữu: /billing/**, /invoices/**, /print/invoices/**, /api/invoices/** */
const manifest: ModuleManifest = {
  id: "billing",
  name: "Chỉ số & Hóa đơn",
  description: "Bảng giá dịch vụ, ghi chỉ số điện nước, lập & in hóa đơn, thu tiền",
  nav: [
    { href: "/billing", label: "Chỉ số & Hóa đơn", icon: "invoice", permission: "invoice.view", order: 30, mobile: true },
    { href: "/invoices", label: "Hóa đơn & công nợ", icon: "wallet", permission: "invoice.view", order: 31 },
    { href: "/billing/readings", label: "Ghi chỉ số", icon: "meter", permission: "reading.record", order: 32 },
  ],
  roomSections: [
    { id: "billing.room", title: "Hóa đơn & công nợ", order: 30, permission: "invoice.view", Component: RoomBillingSection },
  ],
  buildingSections: [
    { id: "billing.building", title: "Dịch vụ & thu tiền", order: 20, permission: "invoice.view", Component: BuildingBillingSection },
  ],
  dashboardWidgets: [
    { id: "billing.collection", title: "Thu tiền", order: 20, permission: "invoice.view", Component: CollectionWidget },
  ],
};
export default manifest;
