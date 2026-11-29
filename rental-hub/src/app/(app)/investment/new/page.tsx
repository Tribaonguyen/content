import { can, requirePermission } from "@/core/auth/session";
import { PageHeader } from "@/components/ui/Page";
import { blankInputs } from "@/modules/investment/model";
import { listBuildingOptions, listInvestorOptions } from "@/modules/investment/queries";
import { ProjectForm } from "@/modules/investment/components/ProjectForm";

export const metadata = { title: "Lập dự án đầu tư" };

export default async function NewInvestmentPage() {
  const user = await requirePermission("investment.manage");
  const [investors, buildings] = await Promise.all([listInvestorOptions(user), listBuildingOptions(user)]);
  return (
    <>
      <PageHeader title="Lập dự án đầu tư" description="Nhập thông số — kết quả được tính lại ngay khi gõ." back={{ href: "/investment", label: "Kế hoạch đầu tư" }} />
      <ProjectForm
        initialMeta={{ name: "", model: "master_lease", status: "draft", investorId: "", buildingId: "", address: "", districtOld: "", marketZone: "", scaleNote: "", note: "" }}
        initialInputs={blankInputs()}
        investors={investors}
        buildings={buildings}
        canSuggest={can(user, "market.view")}
      />
    </>
  );
}
