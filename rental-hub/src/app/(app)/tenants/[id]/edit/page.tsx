import { notFound } from "next/navigation";
import { requirePermission } from "@/core/auth/session";
import { PageHeader } from "@/components/ui/Page";
import { Card, CardBody } from "@/components/ui/Card";
import { canViewSensitive, getTenantDetail, listAccessibleBuildings } from "@/modules/customers/queries";
import { TenantForm } from "@/modules/customers/components/TenantForm";

export const metadata = { title: "Sửa hồ sơ khách" };

export default async function EditTenantPage(props: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("tenant.manage");
  const { id } = await props.params;
  const detail = await getTenantDetail(user, id);
  if (!detail) notFound();
  const buildings = await listAccessibleBuildings(user);
  const t = detail.tenant;
  return (
    <>
      <PageHeader title={`Sửa hồ sơ: ${t.fullName}`} back={{ href: `/tenants/${t.id}`, label: t.fullName }} />
      <Card>
        <CardBody>
          <TenantForm tenantId={t.id} buildings={buildings} initial={t} sensitive={canViewSensitive(user)} cancelHref={`/tenants/${t.id}`} />
        </CardBody>
      </Card>
    </>
  );
}
