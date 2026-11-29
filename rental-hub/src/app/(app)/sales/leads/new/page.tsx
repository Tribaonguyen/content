import { can, requirePermission } from "@/core/auth/session";
import { Card, CardBody } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/Page";
import { createLeadAction } from "@/modules/sales/actions";
import { listSalesPeople } from "@/modules/sales/queries";
import { LeadForm } from "@/modules/sales/components/LeadForm";

export const metadata = { title: "Khách mới" };

export default async function NewLeadPage() {
  const user = await requirePermission("lead.manage");
  const assignees = can(user, "lead.view_all") ? (await listSalesPeople()).filter((p) => p.id !== user.id) : undefined;
  return (
    <>
      <PageHeader
        back={{ href: "/sales/leads", label: "Khách tiềm năng" }}
        title="Khách mới"
        description="Nhập SĐT trước — hệ thống tự kiểm tra trùng & luật giữ khách 14 ngày."
      />
      <Card className="max-w-3xl">
        <CardBody>
          <LeadForm action={createLeadAction} mode="create" assignees={assignees} />
        </CardBody>
      </Card>
    </>
  );
}
