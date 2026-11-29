import Link from "next/link";
import Form from "next/form";
import { Plus, Search, Phone, DoorOpen } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { TEMP_RESIDENCE, TENANT_SEGMENTS } from "@/core/labels";
import { PageHeader, EmptyState } from "@/components/ui/Page";
import { Card } from "@/components/ui/Card";
import { ButtonLink, Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Form";
import { LabelBadge } from "@/components/ui/Badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { canViewSensitive, listAccessibleBuildings, listTenants } from "@/modules/customers/queries";
import { TENANT_RENTAL_STATUS, type TenantRentalStatus } from "@/modules/customers/logic";
import {
  MaskedHint, NoticeBadge, Pagination, TenantStatusBadge, pageNumber, readParams,
} from "@/modules/customers/components/bits";

export const metadata = { title: "Khách thuê" };

const KEYS = ["q", "buildingId", "status", "segment", "temp", "page"] as const;

export default async function TenantsPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("tenant.view");
  const p = readParams(await props.searchParams, KEYS);
  const status = p.status && p.status in TENANT_RENTAL_STATUS ? (p.status as TenantRentalStatus) : undefined;
  const segment = p.segment && p.segment in TENANT_SEGMENTS ? p.segment : undefined;
  const temp = p.temp && p.temp in TEMP_RESIDENCE ? p.temp : undefined;
  const filters = { q: p.q, buildingId: p.buildingId, status, segment, temp };
  const [blds, res] = await Promise.all([
    listAccessibleBuildings(user),
    listTenants(user, { ...filters, page: pageNumber(p.page) }),
  ]);
  const sensitive = canViewSensitive(user);
  const canManage = can(user, "tenant.manage");
  const hasFilter = Object.values(filters).some(Boolean);

  return (
    <>
      <PageHeader
        title="Khách thuê"
        description={`${res.total} khách trong phạm vi quản lý`}
        actions={canManage && <ButtonLink href={p.buildingId ? `/tenants/new?buildingId=${p.buildingId}` : "/tenants/new"}><Plus className="size-4" /> Thêm khách</ButtonLink>}
      />

      <Card className="mb-4">
        <Form action="/tenants" className="grid grid-cols-2 gap-3 p-4 md:grid-cols-6">
          <div className="relative col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input name="q" defaultValue={p.q} className="pl-9" aria-label="Tìm kiếm"
              placeholder={sensitive ? "Tên, SĐT hoặc CCCD..." : "Tên khách..."} />
          </div>
          <Select name="buildingId" defaultValue={p.buildingId ?? ""} aria-label="Tòa nhà">
            <option value="">Tất cả tòa</option>
            {blds.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
          </Select>
          <Select name="status" defaultValue={status ?? ""} aria-label="Trạng thái thuê">
            <option value="">Mọi trạng thái</option>
            {Object.entries(TENANT_RENTAL_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select name="segment" defaultValue={segment ?? ""} aria-label="Phân khúc">
            <option value="">Mọi phân khúc</option>
            {Object.entries(TENANT_SEGMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select name="temp" defaultValue={temp ?? ""} aria-label="Tạm trú">
            <option value="">Tạm trú: tất cả</option>
            {Object.entries(TEMP_RESIDENCE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <div className="col-span-2 flex gap-2 md:col-span-6 md:justify-end">
            {hasFilter && <ButtonLink href="/tenants" variant="ghost" className="flex-1 md:flex-none">Xóa lọc</ButtonLink>}
            <Button type="submit" variant="secondary" className="flex-1 md:flex-none"><Search className="size-4" /> Lọc</Button>
          </div>
        </Form>
      </Card>

      {!sensitive && <MaskedHint className="mb-3" />}

      <Card>
        {res.rows.length === 0 ? (
          <EmptyState
            title={hasFilter ? "Không có khách phù hợp bộ lọc" : "Chưa có khách thuê"}
            description={hasFilter ? "Thử bỏ bớt điều kiện lọc hoặc tìm theo tên khác." : "Khách sẽ xuất hiện khi bạn thêm hồ sơ hoặc lập hợp đồng."}
            action={canManage && !hasFilter ? <ButtonLink href="/tenants/new"><Plus className="size-4" /> Thêm khách</ButtonLink> : undefined}
          />
        ) : (
          <>
            {/* Mobile: thẻ */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {res.rows.map((t) => (
                <li key={t.id}>
                  <Link href={`/tenants/${t.id}`} className="block space-y-1.5 px-4 py-3 active:bg-slate-50">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-slate-900">{t.fullName}</p>
                      <TenantStatusBadge status={t.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                      {t.phone && <span className="inline-flex items-center gap-1"><Phone className="size-3.5" /> {t.phone}</span>}
                      <span className="inline-flex items-center gap-1">
                        <DoorOpen className="size-3.5" />
                        {t.current.length ? t.current.map((c) => `${c.buildingCode} · P.${c.roomCode}`).join(", ") : t.buildingCode}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <LabelBadge map={TEMP_RESIDENCE} value={t.tempResidenceStatus} />
                      {t.segment && TENANT_SEGMENTS[t.segment] && <span className="text-xs text-slate-500">{TENANT_SEGMENTS[t.segment]}</span>}
                      {t.current.some((c) => c.notice) && <NoticeBadge />}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>

            {/* Desktop: bảng */}
            <div className="hidden md:block">
              <Table>
                <THead>
                  <TR>
                    <TH>Khách thuê</TH>
                    <TH>SĐT</TH>
                    <TH>Tòa / phòng hiện tại</TH>
                    <TH>Trạng thái</TH>
                    <TH>Tạm trú</TH>
                  </TR>
                </THead>
                <TBody>
                  {res.rows.map((t) => (
                    <TR key={t.id}>
                      <TD>
                        <Link href={`/tenants/${t.id}`} className="font-medium text-slate-900 hover:text-brand-700">{t.fullName}</Link>
                        <p className="text-xs text-slate-500">
                          {[t.segment ? TENANT_SEGMENTS[t.segment] : null, t.occupation].filter(Boolean).join(" · ") || "—"}
                        </p>
                      </TD>
                      <TD className="whitespace-nowrap tabular-nums">{t.phone ?? "—"}</TD>
                      <TD>
                        {t.current.length ? (
                          <div className="flex flex-wrap gap-x-2">
                            {t.current.map((c) => (
                              <Link key={c.contractId} href={`/rooms/${c.roomId}`} className="hover:text-brand-700">
                                {c.buildingCode} · P.{c.roomCode}
                              </Link>
                            ))}
                          </div>
                        ) : <span className="text-slate-500">{t.buildingCode}</span>}
                      </TD>
                      <TD>
                        <div className="flex flex-wrap gap-1">
                          <TenantStatusBadge status={t.status} />
                          {t.current.some((c) => c.notice) && <NoticeBadge />}
                        </div>
                      </TD>
                      <TD><LabelBadge map={TEMP_RESIDENCE} value={t.tempResidenceStatus} /></TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
            <Pagination base="/tenants" params={{ ...filters, status }} page={res.page} total={res.total} pageSize={res.pageSize} />
          </>
        )}
      </Card>
    </>
  );
}
