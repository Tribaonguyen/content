import { requirePermission } from "@/core/auth/session";
import { Card, CardBody } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/Page";
import { CreateUserForm } from "@/modules/settings/components/UserForm";
import { createUserAction } from "@/modules/settings/actions";
import { scopeOptions } from "@/modules/settings/queries";
import { grantableRoles } from "@/modules/settings/logic";

export const metadata = { title: "Thêm người dùng" };

export default async function NewUserPage() {
  const user = await requirePermission("user.manage");
  const options = await scopeOptions(user);
  return (
    <>
      <PageHeader
        title="Thêm người dùng"
        description="Tạo tài khoản đăng nhập, chọn vai trò và phạm vi dữ liệu cho nhân viên / chủ đầu tư."
        back={{ href: "/settings/users", label: "Người dùng" }}
      />
      <Card className="max-w-4xl">
        <CardBody>
          <CreateUserForm action={createUserAction} roles={grantableRoles(user)} scopeOptions={options} />
        </CardBody>
      </Card>
    </>
  );
}
