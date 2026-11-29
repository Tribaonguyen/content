import { requireUser } from "@/core/auth/session";
import { ROLE_LABELS } from "@/core/permissions";
import { APP_NAME } from "@/core/config";
import { navFor } from "@/modules/registry";
import { personaNav, PERSONAS } from "@/core/personas";
import { AppShell } from "@/components/shell/AppShell";
import { logoutAction } from "@/app/login/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // requireUser chuyển tài khoản đang dùng mật khẩu tạm (mustChangePassword) sang /login/change-password:
  // không trang nào trong khung app hiển thị cho tới khi đổi mật khẩu xong (vẫn đăng xuất được ở màn đó).
  const user = await requireUser();
  const allowed = [{ href: "/", label: "Tổng quan", icon: "dashboard" as const }, ...navFor(user).map(({ href, label, icon }) => ({ href, label, icon }))];
  const { tabs, more } = personaNav(user.role, allowed);
  return (
    <AppShell appName={APP_NAME} user={{ name: user.name, roleLabel: ROLE_LABELS[user.role] }}
      persona={PERSONAS[user.role].title} tabs={tabs} more={more} logoutAction={logoutAction}>
      {children}
    </AppShell>
  );
}
