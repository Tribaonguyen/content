import { notFound } from "next/navigation";
import { requirePermission } from "@/core/auth/session";
import { assertBuildingAccess } from "@/core/scope";
import { PageHeader } from "@/components/ui/Page";
import { getBuilding, listInvestorOptions } from "@/modules/properties/queries";
import { buildingFormValues } from "@/modules/properties/form-values";
import { isUuid } from "@/modules/properties/logic";
import { BuildingForm } from "@/modules/properties/components/BuildingForm";

export const metadata = { title: "Sửa tòa nhà" };

export default async function EditBuildingPage(props: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("building.manage");
  const { id } = await props.params;
  if (!isUuid(id)) notFound();
  try {
    await assertBuildingAccess(user, id);
  } catch {
    notFound();
  }
  const building = await getBuilding(user, id);
  if (!building) notFound();
  const isAdmin = user.role === "admin";
  const investors = isAdmin ? await listInvestorOptions(user) : [];

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={`Sửa tòa ${building.code}`}
        description={building.name}
        back={{ href: `/buildings/${building.id}`, label: building.name }}
      />
      <BuildingForm
        mode="edit"
        buildingId={building.id}
        defaults={buildingFormValues(building)}
        investors={investors}
        canChooseInvestor={isAdmin}
        investorName={building.investorName}
        cancelHref={`/buildings/${building.id}`}
      />
    </div>
  );
}
