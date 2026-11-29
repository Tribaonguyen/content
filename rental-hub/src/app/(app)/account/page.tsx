import { requireUser } from "@/core/auth/session";
import { ROLE_LABELS } from "@/core/permissions";
import { PageHeader, InfoList } from "@/components/ui/Page";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { ChangePasswordForm } from "./ChangePasswordForm";

export const metadata = { title: "Tài khoản của tôi" };

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <>
      <PageHeader title="Tài khoản của tôi" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Thông tin" />
          <CardBody>
            <InfoList items={[
              { label: "Họ tên", value: user.name },
              { label: "Email", value: user.email },
              { label: "Vai trò", value: ROLE_LABELS[user.role] },
            ]} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Đổi mật khẩu" />
          <CardBody><ChangePasswordForm /></CardBody>
        </Card>
      </div>
    </>
  );
}
