import type { ModuleManifest } from "@/core/modules";
import { InvestmentWidget } from "./components/widget";

/** Module KẾ HOẠCH ĐẦU TƯ — sở hữu: /investment/**, /print/investment/[id] */
const manifest: ModuleManifest = {
  id: "investment",
  name: "Kế hoạch đầu tư",
  description: "Mô hình thuê → cải tạo → cho thuê lại: vốn, dòng tiền, hoàn vốn, IRR/NPV, độ nhạy, chia lợi nhuận nhà đầu tư",
  nav: [
    { href: "/investment", label: "Kế hoạch đầu tư", icon: "trending", permission: "investment.view", order: 50 },
  ],
  roomSections: [],
  buildingSections: [],
  dashboardWidgets: [
    { id: "investment.projects", title: "Dự án đầu tư", order: 50, permission: "investment.view", Component: InvestmentWidget },
  ],
};
export default manifest;
