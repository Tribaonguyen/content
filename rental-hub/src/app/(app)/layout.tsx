import { requireUser } from "@/core/auth/session";
import { ROLE_LABELS } from "@/core/permissions";
import { APP_NAME } from "@/core/config";
import { navFor } from "@/modules/registry";
import { AppShell } from "@/components/shell/AppShell";
import { logoutAction } from "@/app/login/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const nav = navFor(user).map(({ href, label, icon, mobile }) => ({ href, label, icon, mobile }));
  return (
    <AppShell appName={APP_NAME} user={{ name: user.name, roleLabel: ROLE_LABELS[user.role] }} nav={nav} logoutAction={logoutAction}>
      {children}
    </AppShell>
  );
}
