import { requirePermission } from "@/core/auth/session";
import { Card, CardHeader } from "@/components/ui/Card";
import { StatCard } from "@/components/ui/Page";
import { SettingsHeader } from "@/modules/settings/components/SettingsHeader";
import { PermissionMatrix } from "@/modules/settings/components/PermissionMatrix";
import { settingsOverview } from "@/modules/settings/queries";

export const metadata = { title: "Quản trị hệ thống" };

export default async function SettingsPage() {
  const user = await requirePermission("user.manage");
  const ov = await settingsOverview(user);
  return (
    <>
      <SettingsHeader user={user} active="matrix" />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Chủ đầu tư" value={ov.investors} href="/settings/investors" />
        <StatCard label="Tài khoản hoạt động" value={ov.activeUsers} href="/settings/users?status=active" />
        <StatCard label="Tài khoản bị khóa" value={ov.lockedUsers} tone={ov.lockedUsers ? "warn" : "default"} href="/settings/users?status=locked" />
        {ov.activeSessions !== null && <StatCard label="Phiên đăng nhập còn hạn" value={ov.activeSessions} />}
      </div>
      <Card>
        <CardHeader
          title="Ma trận quyền"
          description="Chỉ đọc. Quyền thao tác gắn cố định theo vai trò; phạm vi dữ liệu (thấy CĐT/tòa nào) cấp riêng cho từng tài khoản."
        />
        <PermissionMatrix />
      </Card>
    </>
  );
}
