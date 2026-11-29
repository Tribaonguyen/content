import { requirePermission } from "@/core/auth/session";
import { Card, CardBody } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/Page";
import { createPartnerAction } from "@/modules/sources/actions";
import { PartnerForm } from "@/modules/sources/components/PartnerForm";

export const metadata = { title: "Thêm đối tác nguồn nhà" };

export default async function NewPartnerPage() {
  await requirePermission("source.manage");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Thêm đối tác nguồn nhà"
        description="Sau khi lưu, bấm “Nhập dữ liệu” để dán Google Sheet phòng trống của đối tác."
        back={{ href: "/sources", label: "Nguồn nhà ngoài" }}
      />
      <Card>
        <CardBody>
          <PartnerForm action={createPartnerAction} submitLabel="Thêm đối tác" />
        </CardBody>
      </Card>
    </div>
  );
}
