import { requirePermission } from "@/core/auth/session";
import { Card, CardBody } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/Page";
import { InvestorForm } from "@/modules/settings/components/InvestorForm";
import { createInvestorAction } from "@/modules/settings/actions";

export const metadata = { title: "Thêm chủ đầu tư" };

export default async function NewInvestorPage() {
  await requirePermission("investor.manage");
  return (
    <>
      <PageHeader
        title="Thêm chủ đầu tư"
        description="Sau khi tạo, thêm tòa nhà cho CĐT ở mục Tòa nhà & Phòng và cấp phạm vi cho nhân viên."
        back={{ href: "/settings/investors", label: "Chủ đầu tư" }}
      />
      <Card className="max-w-3xl">
        <CardBody>
          <InvestorForm action={createInvestorAction} submitLabel="Tạo chủ đầu tư" />
        </CardBody>
      </Card>
    </>
  );
}
