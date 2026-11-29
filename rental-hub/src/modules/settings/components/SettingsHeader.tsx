import type { ReactNode } from "react";
import { PageHeader, TabLinks } from "@/components/ui/Page";
import { can, type SessionUser } from "@/core/auth/session";

type Tab = "investors" | "users" | "matrix" | "audit";

/** Tiêu đề + thanh tab chung cho các trang danh sách của Quản trị (tab lọc theo quyền). */
export function SettingsHeader({ user, active, actions }: { user: SessionUser; active: Tab; actions?: ReactNode }) {
  const tabs: { key: Tab; href: string; label: string; show: boolean }[] = [
    { key: "investors", href: "/settings/investors", label: "Chủ đầu tư", show: can(user, "investor.manage") },
    { key: "users", href: "/settings/users", label: "Người dùng", show: can(user, "user.manage") },
    { key: "matrix", href: "/settings", label: "Ma trận quyền", show: can(user, "user.manage") },
    { key: "audit", href: "/settings/audit", label: "Nhật ký kiểm toán", show: can(user, "user.manage") },
  ];
  return (
    <>
      <PageHeader
        title="Quản trị hệ thống"
        description="Chủ đầu tư, tài khoản, vai trò, phạm vi dữ liệu và nhật ký kiểm toán"
        actions={actions}
      />
      <TabLinks items={tabs.filter((t) => t.show).map((t) => ({ href: t.href, label: t.label, active: t.key === active }))} />
    </>
  );
}
