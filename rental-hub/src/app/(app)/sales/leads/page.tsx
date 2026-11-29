import Link from "next/link";
import { Phone, Plus, Search, MapPin } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { formatDate, formatDateTime } from "@/core/format";
import { LEAD_SOURCES, LEAD_STAGE } from "@/core/labels";
import { Card } from "@/components/ui/Card";
import { EmptyState, PageHeader, TabLinks } from "@/components/ui/Page";
import { ButtonLink, buttonClass } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Form";
import { buildQuery, one, type SearchParamsLike } from "@/modules/sales/logic";
import { countPoolLeads, listLeads, listSalesPeople } from "@/modules/sales/queries";
import { Budget, StageBadge } from "@/modules/sales/components/bits";
import { ClaimButton } from "@/modules/sales/components/LeadActions";

export const metadata = { title: "Khách tiềm năng" };

export default async function LeadsPage(props: { searchParams: Promise<SearchParamsLike> }) {
  const user = await requirePermission("sales.view");
  const sp = await props.searchParams;
  const viewAll = can(user, "lead.view_all");
  const canManage = can(user, "lead.manage");
  const tabRaw = one(sp.tab);
  const tab: "all" | "mine" | "pool" = tabRaw === "pool" || tabRaw === "mine" ? tabRaw : "all";
  const f = { stage: one(sp.stage), ownerId: one(sp.ownerId), source: one(sp.source), q: one(sp.q) };
  const [rows, poolCount, people] = await Promise.all([
    listLeads(user, { ...f, tab }),
    countPoolLeads(),
    viewAll ? listSalesPeople() : Promise.resolve([]),
  ]);
  const q = (o: Record<string, string | undefined>) => `/sales/leads${buildQuery({ ...f, tab: tab === "all" ? undefined : tab, ...o })}`;

  return (
    <>
      <PageHeader
        title="Khách tiềm năng"
        description={`${rows.length} khách`}
        actions={canManage && <ButtonLink href="/sales/leads/new"><Plus className="size-4" /> Khách mới</ButtonLink>}
      />
      <TabLinks items={[
        { href: q({ tab: undefined }), label: "Tất cả", active: tab === "all" },
        { href: q({ tab: "mine" }), label: "Của tôi", active: tab === "mine" },
        { href: q({ tab: "pool" }), label: <>Khách chưa có người nhận {poolCount > 0 && <span className="ml-1 rounded-full bg-orange-100 px-1.5 text-xs text-orange-700">{poolCount}</span>}</>, active: tab === "pool" },
      ]} />

      <form method="get" className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
        <div className="relative col-span-2 sm:min-w-64 sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input name="q" defaultValue={f.q ?? ""} placeholder="Tìm tên hoặc SĐT" className="pl-9" />
        </div>
        <Select name="stage" defaultValue={f.stage ?? ""} aria-label="Giai đoạn" className="sm:w-40">
          <option value="">Mọi giai đoạn</option>
          {Object.entries(LEAD_STAGE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
        <Select name="source" defaultValue={f.source ?? ""} aria-label="Nguồn" className="sm:w-40">
          <option value="">Mọi nguồn</option>
          {Object.entries(LEAD_SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        {viewAll && (
          <Select name="ownerId" defaultValue={f.ownerId ?? ""} aria-label="Sale" className="col-span-2 sm:w-48">
            <option value="">Mọi sale</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        )}
        <button className={buttonClass("secondary", "md", "col-span-2 sm:col-span-1")}>Lọc</button>
      </form>

      <Card>
        {rows.length === 0 ? (
          <EmptyState
            title={tab === "pool" ? "Không có khách chờ nhận" : "Chưa có khách nào"}
            description={tab === "pool" ? "Khách chưa giao sale sẽ hiện ở đây để ai rảnh nhận." : "Thêm khách mới để bắt đầu gợi ý phòng & gửi link."}
            action={canManage && tab !== "pool" ? <ButtonLink href="/sales/leads/new"><Plus className="size-4" /> Khách mới</ButtonLink> : undefined}
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((l) => (
              <li key={l.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/sales/leads/${l.id}`} className="font-semibold text-slate-900 hover:text-brand-700">{l.fullName}</Link>
                    <StageBadge stage={l.stage} />
                    {l.source && <span className="text-xs text-slate-500">{LEAD_SOURCES[l.source] ?? l.source}</span>}
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-slate-600">
                    {l.phone && <span className="inline-flex items-center gap-1 tabular-nums"><Phone className="size-3.5 text-slate-400" />{l.phone}</span>}
                    <Budget min={l.budgetMin} max={l.budgetMax} />
                    {l.desiredAreas.length > 0 && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5 text-slate-400" />{l.desiredAreas.join(", ")}</span>}
                    {l.moveInDate && <span>Dọn vào {formatDate(l.moveInDate)}</span>}
                  </p>
                </div>
                <div className="flex shrink-0 items-center justify-between gap-3 text-xs text-slate-500 sm:flex-col sm:items-end sm:gap-1">
                  <span>{l.ownerName ? <>Sale: <b className="text-slate-700">{l.ownerName}</b>{l.retentionUntil && <> · giữ đến {formatDate(l.retentionUntil)}</>}</> : <span className="font-medium text-orange-700">Chưa có người nhận</span>}</span>
                  <span>Tương tác {formatDateTime(l.lastActivityAt)}</span>
                  {!l.ownerId && canManage && <ClaimButton leadId={l.id} size="sm" />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
