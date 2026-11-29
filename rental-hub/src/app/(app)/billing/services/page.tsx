import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Pencil, Plus } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { formatVND } from "@/core/format";
import { SERVICE_KIND } from "@/core/labels";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink, buttonClass } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, PageHeader } from "@/components/ui/Page";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { cn } from "@/components/ui/cn";
import { listBuildingsForUser, listServices } from "@/modules/billing/queries";
import { first, type SearchParams } from "@/modules/billing/params";
import { BuildingPeriodBar } from "@/modules/billing/components/BuildingPeriodBar";
import { ServiceForm } from "@/modules/billing/components/ServiceForm";

export const metadata = { title: "Bảng giá dịch vụ" };

export default async function ServicesPage(props: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("invoice.view");
  const sp = await props.searchParams;
  const buildings = await listBuildingsForUser(user);
  if (buildings.length === 0) {
    return (
      <>
        <PageHeader title="Bảng giá dịch vụ" />
        <Card><EmptyState title="Bạn chưa được phân quyền tòa nhà nào" /></Card>
      </>
    );
  }
  const buildingId = first(sp.buildingId) ?? buildings[0].id;
  const data = await listServices(user, buildingId);
  if (!data) notFound();
  const canEdit = can(user, "service.manage");
  const edit = canEdit ? first(sp.edit) : undefined;
  const editing = edit && edit !== "new" ? data.services.find((s) => s.id === edit) : undefined;
  if (edit && edit !== "new" && !editing) notFound();
  const base = `/billing/services?buildingId=${buildingId}`;
  const nextOrder = Math.max(-1, ...data.services.map((s) => s.sortOrder)) + 1;

  return (
    <>
      <PageHeader
        title="Bảng giá dịch vụ"
        description={`${data.building.name} · giá chỉ áp dụng cho hóa đơn lập sau khi thay đổi`}
        back={{ href: `/billing?buildingId=${buildingId}`, label: "Chỉ số & Hóa đơn" }}
        actions={canEdit && !edit ? <ButtonLink href={`${base}&edit=new`} size="sm"><Plus className="size-4" /> Thêm dịch vụ</ButtonLink> : undefined}
      />
      <BuildingPeriodBar basePath="/billing/services" buildings={buildings} buildingId={buildingId} period={null} />

      {first(sp.saved) && !edit && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <CheckCircle2 className="size-4" /> Đã lưu bảng giá. Giá mới áp dụng cho các hóa đơn lập từ bây giờ.
        </div>
      )}

      {edit && (
        <Card className="mb-4">
          <CardHeader title={editing ? `Sửa dịch vụ: ${editing.name}` : "Thêm dịch vụ"} />
          <CardBody>
            <ServiceForm key={edit} buildingId={buildingId} service={editing} nextOrder={nextOrder} cancelHref={base} />
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title={`Dịch vụ (${data.services.length})`} description="Dịch vụ của hợp đồng lấy từ bảng giá này khi lập HĐ; giá riêng theo HĐ (nếu có) được ưu tiên." />
        {data.services.length === 0 ? (
          <EmptyState title="Chưa có dịch vụ nào" description="Thêm điện, nước, internet, phí dịch vụ, gửi xe..." action={canEdit ? <ButtonLink href={`${base}&edit=new`} size="sm">Thêm dịch vụ</ButtonLink> : undefined} />
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <THead>
                  <TR>
                    <TH className="w-12">#</TH><TH>Dịch vụ</TH><TH>Mã</TH><TH>Cách tính</TH><TH className="text-right">Đơn giá</TH><TH>Trạng thái</TH>
                    {canEdit && <TH className="w-20" />}
                  </TR>
                </THead>
                <TBody>
                  {data.services.map((s) => (
                    <TR key={s.id} className={cn(!s.active && "opacity-60", editing?.id === s.id && "bg-brand-50/50")}>
                      <TD className="tabular-nums text-slate-400">{s.sortOrder}</TD>
                      <TD className="font-medium text-slate-900">{s.name}</TD>
                      <TD><code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{s.code}</code></TD>
                      <TD>{SERVICE_KIND[s.kind]}</TD>
                      <TD className="text-right font-semibold tabular-nums">{formatVND(s.unitPrice)}<span className="text-xs font-normal text-slate-500"> /{s.unit}</span></TD>
                      <TD>{s.active ? <Badge tone="green">Đang áp dụng</Badge> : <Badge tone="gray">Đã tắt</Badge>}</TD>
                      {canEdit && (
                        <TD className="text-right">
                          <Link href={`${base}&edit=${s.id}`} className={buttonClass("ghost", "sm")}><Pencil className="size-4" /> Sửa</Link>
                        </TD>
                      )}
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
            <ul className="divide-y divide-slate-100 md:hidden">
              {data.services.map((s) => (
                <li key={s.id} className={cn("flex items-center justify-between gap-3 px-4 py-3", !s.active && "opacity-60")}>
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{s.name} {!s.active && <Badge tone="gray">Đã tắt</Badge>}</p>
                    <p className="text-xs text-slate-500">{SERVICE_KIND[s.kind]} · <code>{s.code}</code></p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-semibold tabular-nums">{formatVND(s.unitPrice)}<span className="text-xs font-normal text-slate-500">/{s.unit}</span></p>
                    {canEdit && <Link href={`${base}&edit=${s.id}`} className="text-xs text-brand-700">Sửa</Link>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </>
  );
}
