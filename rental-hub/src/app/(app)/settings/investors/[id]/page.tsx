import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/core/auth/session";
import { PROPERTY_TYPES } from "@/core/labels";
import { formatDateTime, formatNumber } from "@/core/format";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState, PageHeader } from "@/components/ui/Page";
import { InvestorArchiveForm, InvestorForm } from "@/modules/settings/components/InvestorForm";
import { ActiveBadge, RoleBadge } from "@/modules/settings/components/Badges";
import { getInvestorDetail } from "@/modules/settings/queries";
import { archiveInvestorAction, restoreInvestorAction, updateInvestorAction } from "@/modules/settings/actions";

export const metadata = { title: "Chủ đầu tư" };

export default async function InvestorDetailPage(props: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("investor.manage");
  const { id } = await props.params;
  const detail = await getInvestorDetail(user, id);
  if (!detail) notFound();
  const { investor, buildings, activeBuildingCount, users } = detail;
  const showUsers = can(user, "user.manage");

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{investor.code}</span> · {investor.name}</span>}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {investor.archivedAt ? <Badge tone="gray">Đã lưu trữ {formatDateTime(investor.archivedAt)}</Badge> : <Badge tone="green">Đang hoạt động</Badge>}
            <span>{formatNumber(activeBuildingCount)} tòa đang hoạt động</span>
          </span>
        }
        back={{ href: "/settings/investors", label: "Chủ đầu tư" }}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Thông tin chủ đầu tư" />
            <CardBody>
              <InvestorForm
                action={updateInvestorAction.bind(null, investor.id)}
                initial={{ code: investor.code, name: investor.name, phone: investor.phone, email: investor.email, note: investor.note }}
                submitLabel="Lưu thay đổi"
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={`Tòa nhà (${buildings.length})`} description="Tòa thuộc CĐT này. Thêm/sửa tòa ở mục Tòa nhà & Phòng." />
            {buildings.length === 0 ? (
              <EmptyState title="Chưa có tòa nhà" description="Tạo tòa mới ở mục Tòa nhà & Phòng và chọn chủ đầu tư này." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {buildings.map((b) => (
                  <li key={b.id}>
                    <Link href={`/buildings/${b.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50 sm:px-5">
                      <span className="min-w-0">
                        <span className="font-mono text-sm font-semibold text-brand-700">{b.code}</span>{" "}
                        <span className="font-medium text-slate-900">{b.name}</span>
                        <span className="block truncate text-xs text-slate-500">{b.address}</span>
                      </span>
                      <span className="flex items-center gap-2 text-xs text-slate-500">
                        {PROPERTY_TYPES[b.propertyType] ?? b.propertyType} · {formatNumber(b.roomCount)} phòng
                        {b.archivedAt && <Badge tone="gray">Lưu trữ</Badge>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          {showUsers && (
            <Card>
              <CardHeader title={`Người dùng có phạm vi (${users.length})`} />
              {users.length === 0 ? (
                <EmptyState title="Chưa ai được cấp phạm vi" description="Cấp phạm vi ở trang Người dùng." />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <li key={u.id} className="px-4 py-2.5 sm:px-5">
                      <Link href={`/settings/users/${u.id}`} className="font-medium text-slate-900 hover:underline">{u.name}</Link>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <RoleBadge role={u.role} />
                        {!u.active && <ActiveBadge active={false} />}
                        <span>{u.via.join(", ")}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          <Card>
            <CardHeader title={investor.archivedAt ? "Khôi phục" : "Lưu trữ"} />
            <CardBody>
              <InvestorArchiveForm
                archived={!!investor.archivedAt}
                activeBuildingCount={activeBuildingCount}
                archiveAction={archiveInvestorAction.bind(null, investor.id)}
                restoreAction={restoreInvestorAction.bind(null, investor.id)}
              />
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
