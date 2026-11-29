import { notFound } from "next/navigation";
import { can, requirePermission } from "@/core/auth/session";
import { PageHeader } from "@/components/ui/Page";
import { blankInputs, parseInputs } from "@/modules/investment/model";
import { getProject, listBuildingOptions, listInvestorOptions } from "@/modules/investment/queries";
import { ProjectForm } from "@/modules/investment/components/ProjectForm";

export const metadata = { title: "Sửa dự án đầu tư" };

export default async function EditInvestmentPage(props: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("investment.manage");
  const { id } = await props.params;
  const row = await getProject(user, id);
  if (!row) notFound();
  const p = row.project;
  const parsed = parseInputs(p.inputs);
  const [investors, buildings] = await Promise.all([listInvestorOptions(user), listBuildingOptions(user)]);
  return (
    <>
      <PageHeader title={`Sửa: ${p.name}`} description={<span className="font-mono">{p.code}</span>} back={{ href: `/investment/${p.id}`, label: "Về dự án" }} />
      {!parsed && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Thông số đã lưu không đọc được (phiên bản cũ hoặc thiếu dữ liệu) — form đang hiện khung trống, hãy nhập lại trước khi lưu.
        </div>
      )}
      <ProjectForm
        id={p.id}
        initialMeta={{
          name: p.name, model: p.model, status: p.status, investorId: p.investorId ?? "", buildingId: p.buildingId ?? "",
          address: p.address ?? "", districtOld: p.districtOld ?? "", marketZone: p.marketZone ?? "", scaleNote: p.scaleNote ?? "", note: p.note ?? "",
        }}
        initialInputs={parsed ?? blankInputs()}
        investors={investors}
        buildings={buildings}
        canSuggest={can(user, "market.view")}
      />
    </>
  );
}
