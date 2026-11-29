import Link from "next/link";
import { requirePermission } from "@/core/auth/session";
import { buttonClass } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState, PageHeader } from "@/components/ui/Page";
import { first, isUuid, type SearchParams } from "@/modules/sources/logic";
import { listPartners } from "@/modules/sources/queries";
import { ImportForm } from "@/modules/sources/components/ImportForm";

export const metadata = { title: "Nhập dữ liệu nguồn nhà" };

export default async function ImportPage(props: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("source.manage");
  const sp = await props.searchParams;
  const partners = await listPartners(user);
  const pid = first(sp.partnerId);
  const defaultPartnerId = pid && isUuid(pid) && partners.some((p) => p.id === pid) ? pid : undefined;
  const back = defaultPartnerId ? { href: `/sources/partners/${defaultPartnerId}`, label: partners.find((p) => p.id === defaultPartnerId)!.name } : { href: "/sources", label: "Nguồn nhà ngoài" };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Nhập dữ liệu nguồn nhà"
        description="Hệ thống tự dò dòng tiêu đề, điền xuống quận/địa chỉ, tách “501, G03”, đọc giá, loại phòng, ngày trống, chính sách. Bạn xem trước và sửa trước khi xác nhận."
        back={back}
      />
      <Card>
        <CardBody>
          {partners.length === 0 ? (
            <EmptyState
              title="Chưa có đối tác"
              description="Thêm đối tác trước, rồi nhập dữ liệu cho đối tác đó."
              action={<Link href="/sources/partners/new" className={buttonClass("primary", "sm")}>Thêm đối tác</Link>}
            />
          ) : (
            <ImportForm partners={partners.map((p) => ({ id: p.id, name: p.name, sheetUrl: p.sheetUrl }))} defaultPartnerId={defaultPartnerId} />
          )}
        </CardBody>
      </Card>
    </div>
  );
}
