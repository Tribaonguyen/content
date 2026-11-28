import type { ModuleManifest } from "@/core/modules";

/** Module QUẢN TRỊ — sở hữu: /settings/** (chủ đầu tư, người dùng & phân quyền) */
const manifest: ModuleManifest = {
  id: "settings",
  name: "Quản trị hệ thống",
  description: "Chủ đầu tư, tài khoản người dùng, vai trò và phạm vi dữ liệu",
  nav: [
    { href: "/settings", label: "Quản trị", icon: "settings", permission: "user.manage", order: 90 },
  ],
};
export default manifest;
