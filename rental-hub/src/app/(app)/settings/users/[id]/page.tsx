import { notFound } from "next/navigation";
import { requirePermission } from "@/core/auth/session";
import { formatDate, formatDateTime } from "@/core/format";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState, PageHeader } from "@/components/ui/Page";
import { EditUserForm } from "@/modules/settings/components/UserForm";
import { ResetPasswordForm, RevokeSessionsForm } from "@/modules/settings/components/SecurityActions";
import { ActiveBadge, RoleBadge, ScopeChips } from "@/modules/settings/components/Badges";
import { AuditActionLabel, AuditData } from "@/modules/settings/components/AuditTable";
import { getUserDetail, scopeOptions } from "@/modules/settings/queries";
import { firstParam, grantableRoles } from "@/modules/settings/logic";
import { resetPasswordAction, revokeSessionsAction, updateUserAction } from "@/modules/settings/actions";

export const metadata = { title: "Tài khoản" };

export default async function UserDetailPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission("user.manage");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const detail = await getUserDetail(user, id);
  if (!detail) notFound();
  const { user: target, scope, scopeLabels, activeSessions, history } = detail;
  const self = target.id === user.id;
  const options = await scopeOptions(user);

  return (
    <>
      <PageHeader
        title={target.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{target.email}</span>
            <RoleBadge role={target.role} />
            <ActiveBadge active={target.active} />
            {target.mustChangePassword && <Badge tone="amber">Chưa đổi mật khẩu tạm</Badge>}
            {self && <span className="text-xs text-slate-400">(tài khoản của bạn)</span>}
          </span>
        }
        back={{ href: "/settings/users", label: "Người dùng" }}
      />
      {firstParam(sp.created) === "1" && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Đã tạo tài khoản. Gửi email đăng nhập và mật khẩu tạm cho người dùng qua kênh riêng — họ sẽ phải đổi mật khẩu ở lần đăng nhập đầu.
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader
              title="Thông tin & phân quyền"
              description={<span className="flex flex-wrap items-center gap-1.5">Phạm vi hiện tại: <ScopeChips labels={scopeLabels} max={8} /></span>}
            />
            <CardBody>
              <EditUserForm
                action={updateUserAction.bind(null, target.id)}
                roles={grantableRoles(user)}
                scopeOptions={options}
                initial={{
                  name: target.name, email: target.email, phone: target.phone, role: target.role, active: target.active,
                  investorIds: scope.investorIds, buildingIds: scope.buildingIds,
                }}
                self={self}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Lịch sử thay đổi" description="20 thao tác gần nhất trên tài khoản này (nhật ký kiểm toán)." />
            {history.length === 0 ? (
              <EmptyState title="Chưa có thay đổi nào được ghi nhận" />
            ) : (
              <ul className="divide-y divide-slate-100">
                {history.map((h) => (
                  <li key={h.id} className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-start sm:gap-4 sm:px-5">
                    <span className="w-32 shrink-0 text-xs tabular-nums text-slate-500">{formatDateTime(h.createdAt)}</span>
                    <span className="w-48 shrink-0">
                      <AuditActionLabel action={h.action} />
                      <span className="text-xs text-slate-500">bởi {h.actorName ?? "Hệ thống"}</span>
                    </span>
                    <span className="min-w-0 flex-1"><AuditData data={h.data} /></span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Đặt lại mật khẩu" />
            <CardBody>
              <ResetPasswordForm
                action={resetPasswordAction.bind(null, target.id)}
                email={target.email}
                disabledReason={self ? "Bạn không thể tự đặt lại mật khẩu của chính mình tại đây." : undefined}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Phiên đăng nhập" />
            <CardBody>
              <RevokeSessionsForm action={revokeSessionsAction.bind(null, target.id)} activeSessions={activeSessions} self={self} />
            </CardBody>
          </Card>
          <Card>
            <CardBody className="text-xs text-slate-500">Tạo ngày {formatDate(target.createdAt)}</CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
