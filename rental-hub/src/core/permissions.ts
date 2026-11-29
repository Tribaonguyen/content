/**
 * Ma trận quyền theo vai trò. Đây là NGUỒN SỰ THẬT DUY NHẤT về quyền thao tác.
 * Phạm vi dữ liệu (thấy tòa nào) xử lý riêng ở scope.ts.
 * File thuần (không phụ thuộc server) để dùng được cả ở test.
 */
import type { Role } from "@/db/schema/core";

export const PERMISSIONS = [
  "building.view", "building.create", "building.manage",
  "room.view", "room.manage",
  "tenant.view", "tenant.view_sensitive", "tenant.manage",
  "contract.view", "contract.manage",
  "service.manage",
  "reading.record",
  "invoice.view", "invoice.manage", "payment.record",
  "logbook.view", "logbook.write", "logbook.resolve",
  "user.manage", "investor.manage",
  // Giai đoạn 2: Sale phòng · Nguồn nhà ngoài · Thị trường · Kế hoạch đầu tư
  "sales.view", "lead.manage", "lead.view_all", "deal.view", "deal.manage",
  "source.manage", "market.view",
  "investment.view", "investment.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Quản trị hệ thống",
  owner: "Chủ nhà",
  investor: "Nhà đầu tư",
  manager: "Quản lý tòa nhà",
  accountant: "Kế toán",
  technician: "Kỹ thuật",
  sales: "Sales / Môi giới",
};

const ALL = [...PERMISSIONS];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: ALL,
  // CHỦ NHÀ: phòng trống · hư hỏng/sự cố · khách vào/ra · chỉ số & bill hàng tháng — CHỈ trong tòa của mình.
  owner: [
    "building.view", "room.view", "room.manage",
    "tenant.view", "tenant.view_sensitive", "tenant.manage",
    "contract.view", "contract.manage", "reading.record",
    "invoice.view", "invoice.manage", "payment.record",
    "logbook.view", "logbook.write", "logbook.resolve",
  ],
  // NHÀ ĐẦU TƯ: kế hoạch đầu tư, chi phí, hoàn vốn, dòng tiền (+ xem số liệu vận hành để so kế hoạch vs thực tế). Không sửa dữ liệu vận hành.
  investor: [
    "building.view", "room.view", "tenant.view", "contract.view",
    "invoice.view", "logbook.view",
    "market.view", "investment.view", "investment.manage",
  ],
  manager: [
    "building.view", "building.manage", "room.view", "room.manage",
    "tenant.view", "tenant.view_sensitive", "tenant.manage",
    "contract.view", "contract.manage", "service.manage", "reading.record",
    "invoice.view", "invoice.manage", "payment.record",
    "logbook.view", "logbook.write", "logbook.resolve",
    "sales.view", "lead.manage", "lead.view_all", "deal.view", "deal.manage",
    "source.manage", "market.view", "investment.view",
  ],
  accountant: [
    "building.view", "room.view", "tenant.view", "tenant.view_sensitive",
    "contract.view", "invoice.view", "invoice.manage", "payment.record",
    "logbook.view",
    "deal.view", "market.view",
  ],
  technician: [
    "building.view", "room.view", "reading.record",
    "logbook.view", "logbook.write", "logbook.resolve",
  ],
  sales: [
    "building.view", "room.view", "tenant.view", "logbook.view",
    "sales.view", "lead.manage", "deal.view", "deal.manage", "market.view",
  ],
};

export function roleCan(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
