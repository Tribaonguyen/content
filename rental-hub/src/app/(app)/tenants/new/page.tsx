import { requirePermission } from "@/core/auth/session";
import { PageHeader, EmptyState } from "@/components/ui/Page";
import { Card, CardBody } from "@/components/ui/Card";
import { canViewSensitive, listAccessibleBuildings } from "@/modules/customers/queries";
import { TenantForm } from "@/modules/customers/components/TenantForm";

export const metadata = { title: "Thêm khách thuê" };

export default async function NewTenantPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("tenant.manage");
  const sp = await props.searchParams;
  const buildings = await listAccessibleBuildings(user);
  const wanted = typeof sp.buildingId === "string" ? sp.buildingId : undefined;
  const buildingId = buildings.find((b) => b.id === wanted)?.id ?? (buildings.length === 1 ? buildings[0].id : "");
  return (
    <>
      <PageHeader title="Thêm khách thuê" description="Hồ sơ khách dùng cho hợp đồng, tạm trú và liên hệ." back={{ href: "/tenants", label: "Khách thuê" }} />
      <Card>
        <CardBody>
          {buildings.length === 0 ? (
            <EmptyState title="Bạn chưa được giao tòa nhà nào" description="Liên hệ quản trị để được cấp phạm vi quản lý." />
          ) : (
            <TenantForm buildings={buildings} initial={{ buildingId }} sensitive={canViewSensitive(user)} cancelHref="/tenants" />
          )}
        </CardBody>
      </Card>
    </>
  );
}
