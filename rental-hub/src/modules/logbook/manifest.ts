import type { ModuleManifest } from "@/core/modules";

/** Module NHẬT KÝ TÒA NHÀ & PHÒNG — sở hữu: /logbook/** */
const manifest: ModuleManifest = {
  id: "logbook",
  name: "Nhật ký vận hành",
  description: "Sự cố, bảo trì, kiểm tra, PCCC, vệ sinh và nhật ký tự động của tòa nhà/phòng",
  nav: [
    { href: "/logbook", label: "Nhật ký", icon: "logbook", permission: "logbook.view", order: 40, mobile: true },
  ],
  roomSections: [],
  buildingSections: [],
  dashboardWidgets: [],
};
export default manifest;
