import { notFound } from "next/navigation";
import { requirePermission } from "@/core/auth/session";
import { NotFoundError } from "@/core/errors";
import { PageHeader } from "@/components/ui/Page";
import { Card, CardBody } from "@/components/ui/Card";
import { loadPolicyTarget } from "@/modules/sales/board";
import { isPolicyEmpty, policyFromLegacy, policyToForm } from "@/modules/sales/logic";
import { PolicyForm } from "@/modules/sales/components/PolicyForm";

export const metadata = { title: "Sửa chính sách sale" };

/** Sửa chính sách sale của tòa — quyền building.manage (quản lý tòa / admin) trong phạm vi. */
export default async function SalesPolicyPage(props: { params: Promise<{ buildingId: string }> }) {
  const user = await requirePermission("building.manage");
  const { buildingId } = await props.params;
  let b: Awaited<ReturnType<typeof loadPolicyTarget>>;
  try {
    b = await loadPolicyTarget(user, buildingId);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const policy = isPolicyEmpty(b.policy) ? policyFromLegacy(b.pct, b.note) : b.policy;
  return (
    <>
      <PageHeader back={{ href: `/sales/board/${b.id}`, label: b.name }} title="Chính sách sale" description="Sale thấy trên Bảng hàng & tin Zalo. Hoa hồng và ghi chú không bao giờ hiện cho khách." />
      <Card className="max-w-2xl"><CardBody><PolicyForm buildingId={b.id} defaults={policyToForm(policy)} /></CardBody></Card>
    </>
  );
}
