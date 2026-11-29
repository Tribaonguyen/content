import Link from "next/link";
import Form from "next/form";
import { Plus, Search } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { CONTRACT_STATUS, DEPOSIT_STATUS } from "@/core/labels";
import { CONTRACT_STATUSES, type ContractStatus } from "@/db/schema/customers";
import { formatDate, formatVND } from "@/core/format";
import { PageHeader, EmptyState, TabLinks } from "@/components/ui/Page";
import { Card } from "@/components/ui/Card";
import { ButtonLink, Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Form";
import { LabelBadge } from "@/components/ui/Badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { listAccessibleBuildings, listContracts, type ContractFlag } from "@/modules/customers/queries";
import { DaysLeftBadge, NoticeBadge, Pagination, hrefWith, pageNumber, readParams } from "@/modules/customers/components/bits";

export const metadata = { title: "Hợp đồng" };

const KEYS = ["q", "buildingId", "status", "flag", "page"] as const;
const FLAGS: Record<ContractFlag, string> = {
  exp30: "Hết hạn ≤ 30 ngày",
  exp60: "Hết hạn ≤ 60 ngày",
  notice: "Đã báo trả",
};

export default async function ContractsPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("contract.view");
  const p = readParams(await props.searchParams, KEYS);
  const flag = p.flag && p.flag in FLAGS ? (p.flag as ContractFlag) : undefined;
  const status = p.status === "all" || (CONTRACT_STATUSES as readonly string[]).includes(p.status ?? "")
    ? (p.status as ContractStatus | "all")
    : undefined;
  const filters = { q: p.q, buildingId: p.buildingId, status: flag ? undefined : status, flag };
  const [blds, res] = await Promise.all([
    listAccessibleBuildings(user),
    listContracts(user, { ...filters, page: pageNumber(p.page) }),
  ]);
  const canManage = can(user, "contract.manage");
  const hasFilter = !!(p.q || p.buildingId || flag || (status && status !== "active"));
  const tabParams = { q: p.q, buildingId: p.buildingId };

  return (
    <>
      <PageHeader
        title="Hợp đồng"
        description={`${res.total} hợp đồng${flag ? ` · ${FLAGS[flag].toLowerCase()}` : res.status !== "all" ? ` · ${CONTRACT_STATUS[res.status].label.toLowerCase()}` : ""}`}
        actions={canManage && <ButtonLink href="/contracts/new"><Plus className="size-4" /> Lập hợp đồng</ButtonLink>}
      />

      <TabLinks items={[
        { href: hrefWith("/contracts", tabParams), label: "Đang hiệu lực", active: !flag && res.status === "active" },
        { href: hrefWith("/contracts", tabParams, { flag: "exp30" }), label: "Sắp hết hạn 30 ngày", active: flag === "exp30" },
        { href: hrefWith("/contracts", tabParams, { flag: "exp60" }), label: "60 ngày", active: flag === "exp60" },
        { href: hrefWith("/contracts", tabParams, { flag: "notice" }), label: "Đã báo trả", active: flag === "notice" },
        { href: hrefWith("/contracts", tabParams, { status: "ended" }), label: "Đã thanh lý", active: !flag && res.status === "ended" },
        { href: hrefWith("/contracts", tabParams, { status: "all" }), label: "Tất cả", active: !flag && res.status === "all" },
      ]} />

      <Card className="mb-4">
        <Form action="/contracts" className="grid grid-cols-2 gap-3 p-4 md:grid-cols-5">
          {flag && <input type="hidden" name="flag" value={flag} />}
          <div className="relative col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input name="q" defaultValue={p.q} className="pl-9" placeholder="Mã HĐ, tên khách, số phòng..." aria-label="Tìm kiếm" />
          </div>
          <Select name="buildingId" defaultValue={p.buildingId ?? ""} aria-label="Tòa nhà">
            <option value="">Tất cả tòa</option>
            {blds.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
          </Select>
          {!flag ? (
            <Select name="status" defaultValue={res.status} aria-label="Trạng thái">
              {CONTRACT_STATUSES.map((s) => <option key={s} value={s}>{CONTRACT_STATUS[s].label}</option>)}
              <option value="all">Mọi trạng thái</option>
            </Select>
          ) : <div className="hidden md:block" />}
          <div className="col-span-2 flex gap-2 md:col-span-1">
            {hasFilter && <ButtonLink href="/contracts" variant="ghost" className="flex-1">Xóa lọc</ButtonLink>}
            <Button type="submit" variant="secondary" className="flex-1"><Search className="size-4" /> Lọc</Button>
          </div>
        </Form>
      </Card>

      <Card>
        {res.rows.length === 0 ? (
          <EmptyState
            title={hasFilter ? "Không có hợp đồng phù hợp" : "Chưa có hợp đồng"}
            description={flag ? "Tốt! Hiện không có hợp đồng nào cần chú ý ở mục này." : "Lập hợp đồng từ trang phòng hoặc nút “Lập hợp đồng”."}
            action={canManage && !hasFilter ? <ButtonLink href="/contracts/new"><Plus className="size-4" /> Lập hợp đồng</ButtonLink> : undefined}
          />
        ) : (
          <>
            <ul className="divide-y divide-slate-100 lg:hidden">
              {res.rows.map((c) => (
                <li key={c.id}>
                  <Link href={`/contracts/${c.id}`} className="block space-y-1.5 px-4 py-3 active:bg-slate-50">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{c.buildingCode} · Phòng {c.roomCode}</p>
                        <p className="truncate text-sm text-slate-600">{c.tenantName}</p>
                      </div>
                      <LabelBadge map={CONTRACT_STATUS} value={c.status} />
                    </div>
                    <p className="text-sm text-slate-500">
                      {formatDate(c.startDate)} → {formatDate(c.moveOutDate ?? c.endDate)} · <span className="font-medium text-slate-800">{formatVND(c.rentAmount)}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <DaysLeftBadge days={c.daysLeft} />
                      {c.status === "active" && c.noticeDate && <NoticeBadge />}
                      <LabelBadge map={DEPOSIT_STATUS} value={c.depositStatus} />
                      <span className="text-xs text-slate-400">{c.code}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden lg:block">
              <Table>
                <THead>
                  <TR>
                    <TH>Mã HĐ</TH><TH>Phòng</TH><TH>Khách đứng tên</TH><TH>Bắt đầu</TH><TH>Kết thúc</TH>
                    <TH className="text-right">Tiền phòng</TH><TH>Cọc</TH><TH>Trạng thái</TH>
                  </TR>
                </THead>
                <TBody>
                  {res.rows.map((c) => (
                    <TR key={c.id}>
                      <TD><Link href={`/contracts/${c.id}`} className="font-medium text-slate-900 hover:text-brand-700">{c.code}</Link></TD>
                      <TD className="whitespace-nowrap"><Link href={`/rooms/${c.roomId}`} className="hover:text-brand-700">{c.buildingCode} · P.{c.roomCode}</Link></TD>
                      <TD>
                        <p className="font-medium text-slate-800">{c.tenantName}</p>
                        {c.tenantPhone && <p className="text-xs tabular-nums text-slate-500">{c.tenantPhone}</p>}
                      </TD>
                      <TD className="whitespace-nowrap">{formatDate(c.startDate)}</TD>
                      <TD className="whitespace-nowrap">
                        {formatDate(c.moveOutDate ?? c.endDate)}
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          <DaysLeftBadge days={c.daysLeft} />
                          {c.status === "active" && c.noticeDate && <NoticeBadge />}
                        </div>
                        {c.status === "active" && c.noticeDate && c.availableFrom && <p className="text-xs text-slate-500">trả {formatDate(c.availableFrom)}</p>}
                      </TD>
                      <TD className="text-right tabular-nums">{formatVND(c.rentAmount)}</TD>
                      <TD>
                        <p className="tabular-nums">{formatVND(c.depositAmount)}</p>
                        <LabelBadge map={DEPOSIT_STATUS} value={c.depositStatus} />
                      </TD>
                      <TD><LabelBadge map={CONTRACT_STATUS} value={c.status} /></TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
            <Pagination base="/contracts" params={{ ...filters, status: filters.status }} page={res.page} total={res.total} pageSize={res.pageSize} />
          </>
        )}
      </Card>
    </>
  );
}
