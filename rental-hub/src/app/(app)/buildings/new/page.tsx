import { requirePermission } from "@/core/auth/session";
import { PageHeader, EmptyState } from "@/components/ui/Page";
import { Card } from "@/components/ui/Card";
import { ButtonLink } from "@/components/ui/Button";
import { listInvestorOptions } from "@/modules/properties/queries";
import { NEW_BUILDING_VALUES } from "@/modules/properties/form-values";
import { BuildingForm } from "@/modules/properties/components/BuildingForm";

export const metadata = { title: "Thêm tòa nhà" };

export default async function NewBuildingPage() {
  const user = await requirePermission("building.create");
  const investors = await listInvestorOptions(user);
  const canChooseInvestor = user.role === "admin" || investors.length > 1;
  const defaults = { ...NEW_BUILDING_VALUES, ...(investors.length === 1 ? { investorId: investors[0].id } : {}) };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Thêm tòa nhà" back={{ href: "/buildings", label: "Tòa nhà & Phòng" }} />
      {investors.length === 0 ? (
        <Card>
          <EmptyState
            title="Chưa có chủ đầu tư"
            description="Cần tạo chủ đầu tư trước khi thêm tòa nhà."
            action={user.role === "admin" && <ButtonLink href="/settings/investors/new">Tạo chủ đầu tư</ButtonLink>}
          />
        </Card>
      ) : (
        <BuildingForm
          mode="create"
          defaults={defaults}
          investors={investors}
          canChooseInvestor={canChooseInvestor}
          investorName={investors[0]?.name}
          cancelHref="/buildings"
        />
      )}
    </div>
  );
}
