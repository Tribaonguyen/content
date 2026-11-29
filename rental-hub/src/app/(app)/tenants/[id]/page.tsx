import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, DoorOpen, FileSignature } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { CONTRACT_STATUS, DEPOSIT_STATUS, LEAD_SOURCES, TEMP_RESIDENCE, TENANT_SEGMENTS } from "@/core/labels";
import { formatDate, formatVND, todayISO } from "@/core/format";
import { PageHeader, EmptyState, InfoList } from "@/components/ui/Page";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, LabelBadge } from "@/components/ui/Badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { getTenantDetail } from "@/modules/customers/queries";
import { daysLeft } from "@/modules/customers/logic";
import { DaysLeftBadge, MaskedHint, NoticeBadge, TenantStatusBadge } from "@/modules/customers/components/bits";
import { TempResidenceForm } from "@/modules/customers/components/TempResidenceForm";

export const metadata = { title: "Hồ sơ khách thuê" };

const GENDER: Record<string, string> = { nam: "Nam", nu: "Nữ", khac: "Khác" };

export default async function TenantDetailPage(props: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("tenant.view");
  const { id } = await props.params;
  const detail = await getTenantDetail(user, id);
  if (!detail) notFound();
  const { tenant: t, building, history, current, status } = detail;
  const canManage = can(user, "tenant.manage");
  const canContract = can(user, "contract.view");
  const today = todayISO();

  return (
    <>
      <PageHeader
        back={{ href: "/tenants", label: "Khách thuê" }}
        title={t.fullName}
        description={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <TenantStatusBadge status={status} />
            <LabelBadge map={TEMP_RESIDENCE} value={t.tempResidenceStatus} />
            {t.segment && TENANT_SEGMENTS[t.segment] && <Badge tone="purple">{TENANT_SEGMENTS[t.segment]}</Badge>}
            <span className="text-slate-500">· Đăng ký tại {building.code} · {building.name}</span>
          </span>
        }
        actions={canManage && <ButtonLink href={`/tenants/${t.id}/edit`} variant="secondary"><Pencil className="size-4" /> Sửa hồ sơ</ButtonLink>}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Hồ sơ cá nhân" description={t.masked ? <MaskedHint /> : undefined} />
            <CardBody>
              <InfoList items={[
                { label: "Số điện thoại", value: t.phone ? (t.masked ? t.phone : <a href={`tel:${t.phone}`} className="text-brand-700 hover:underline">{t.phone}</a>) : "—" },
                { label: "Email", value: t.email ?? "—" },
                { label: "CCCD / hộ chiếu", value: t.idNumber ?? "—" },
                { label: "Ngày cấp", value: formatDate(t.idIssuedDate) },
                { label: "Ngày sinh", value: formatDate(t.dateOfBirth) },
                { label: "Giới tính", value: t.gender ? GENDER[t.gender] ?? t.gender : "—" },
                { label: "Quốc tịch", value: t.nationality },
                { label: "Địa chỉ thường trú", value: t.permanentAddress ?? "—" },
                { label: "Nghề nghiệp", value: t.occupation ?? "—" },
                { label: "Nơi làm việc / học", value: t.workplace ?? "—" },
                { label: "Biển số xe", value: t.vehiclePlates ?? "—" },
                { label: "Liên hệ khẩn cấp", value: t.emergencyContact ?? "—" },
                { label: "Nguồn khách", value: t.source ? LEAD_SOURCES[t.source] ?? t.source : "—" },
                { label: "Ngày tạo hồ sơ", value: formatDate(t.createdAt) },
              ]} />
              {t.note && <p className="mt-4 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{t.note}</p>}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Lịch sử hợp đồng" description={`${history.length} hợp đồng`} />
            {history.length === 0 ? (
              <EmptyState title="Chưa có hợp đồng" description="Khách chưa đứng tên hoặc ở cùng trong hợp đồng nào." />
            ) : (
              <>
                <ul className="divide-y divide-slate-100 md:hidden">
                  {history.map((h) => (
                    <li key={h.id} className="space-y-1 px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        {canContract ? <Link href={`/contracts/${h.id}`} className="font-medium text-slate-900 hover:text-brand-700">{h.code}</Link> : <span className="font-medium">{h.code}</span>}
                        <LabelBadge map={CONTRACT_STATUS} value={h.status} />
                      </div>
                      <p className="text-sm text-slate-600">{h.buildingCode} · P.{h.roomCode} · {h.role === "primary" ? "Đứng tên" : "Ở cùng"}</p>
                      <p className="text-sm text-slate-500">{formatDate(h.startDate)} → {formatDate(h.moveOutDate ?? h.endDate)} · {formatVND(h.rentAmount)}</p>
                    </li>
                  ))}
                </ul>
                <div className="hidden md:block">
                  <Table>
                    <THead><TR><TH>Mã HĐ</TH><TH>Phòng</TH><TH>Vai trò</TH><TH>Thời gian</TH><TH className="text-right">Tiền phòng</TH><TH>Cọc</TH><TH>Trạng thái</TH></TR></THead>
                    <TBody>
                      {history.map((h) => (
                        <TR key={h.id}>
                          <TD>{canContract ? <Link href={`/contracts/${h.id}`} className="font-medium hover:text-brand-700">{h.code}</Link> : h.code}</TD>
                          <TD><Link href={`/rooms/${h.roomId}`} className="hover:text-brand-700">{h.buildingCode} · P.{h.roomCode}</Link></TD>
                          <TD>{h.role === "primary" ? "Đứng tên" : "Ở cùng"}</TD>
                          <TD className="whitespace-nowrap">{formatDate(h.startDate)} → {formatDate(h.moveOutDate ?? h.endDate)}</TD>
                          <TD className="text-right tabular-nums">{formatVND(h.rentAmount)}</TD>
                          <TD><LabelBadge map={DEPOSIT_STATUS} value={h.depositStatus} /></TD>
                          <TD><LabelBadge map={CONTRACT_STATUS} value={h.status} /></TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </div>
              </>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Phòng đang thuê" />
            <CardBody>
              {current.length === 0 ? (
                <EmptyState className="py-4" title="Hiện không thuê phòng nào" />
              ) : (
                <ul className="space-y-3">
                  {current.map((c) => (
                    <li key={c.id} className="rounded-lg border border-slate-200 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <Link href={`/rooms/${c.roomId}`} className="inline-flex items-center gap-1.5 font-semibold text-slate-900 hover:text-brand-700">
                          <DoorOpen className="size-4" /> {c.buildingCode} · Phòng {c.roomCode}
                        </Link>
                        <DaysLeftBadge days={daysLeft(c.endDate, today)} />
                      </div>
                      <p className="mt-1 text-sm text-slate-600">{c.buildingName}</p>
                      <p className="mt-1 text-sm text-slate-600">
                        {formatDate(c.startDate)} → {formatDate(c.endDate)} · {formatVND(c.rentAmount)}/tháng
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {c.noticeDate && <NoticeBadge />}
                        {c.noticeDate && c.availableFrom && <span className="text-xs text-slate-500">dự kiến trả {formatDate(c.availableFrom)}</span>}
                        {canContract && (
                          <Link href={`/contracts/${c.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
                            <FileSignature className="size-4" /> {c.code}
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Đăng ký tạm trú" />
            <CardBody>
              {canManage ? (
                <TempResidenceForm tenantId={t.id} current={t.tempResidenceStatus} />
              ) : (
                <LabelBadge map={TEMP_RESIDENCE} value={t.tempResidenceStatus} />
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
