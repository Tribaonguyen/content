import Link from "next/link";
import { Filter, Plus, Upload } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { LISTING_STATUS } from "@/core/labels";
import { parseMoney } from "@/core/format";
import type { ListingStatus } from "@/db/schema/sources";
import { buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Form";
import { EmptyState, PageHeader, StatCard, TabLinks } from "@/components/ui/Page";
import { first, type SearchParams } from "@/modules/sources/logic";
import { listBatches, listingDistricts, listListings, listPartners } from "@/modules/sources/queries";
import { AutoSubmitSelect } from "@/modules/sources/components/client-utils";
import { BatchesTable, ListingsTable, PartnersTable } from "@/modules/sources/components/tables";

export const metadata = { title: "Nguồn nhà ngoài" };

const STATUS_FILTERS = ["active", "available", "soon", "rented", "inactive"] as const;

export default async function SourcesPage(props: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("source.manage");
  const sp = await props.searchParams;
  const tabRaw = first(sp.tab);
  const tab = tabRaw === "listings" || tabRaw === "imports" ? tabRaw : "partners";
  const showArchived = first(sp.archived) === "1";
  const partners = await listPartners(user, { includeArchived: true });
  const active = partners.filter((p) => !p.archivedAt);
  const totals = active.reduce((s, p) => ({ available: s.available + p.stats.available, soon: s.soon + p.stats.soon }), { available: 0, soon: 0 });
  const staleCount = active.filter((p) => p.stale).length;

  const listingsData = tab === "listings" ? await loadListings(user, sp) : null;
  const batches = tab === "imports" ? await listBatches(user, { limit: 200 }) : null;

  const tabHref = (t: string) => (t === "partners" ? "/sources" : `/sources?tab=${t}`);

  return (
    <>
      <PageHeader
        title="Nguồn nhà ngoài"
        description="Phòng trống của đối tác (chủ nhà, chuỗi CHDV, môi giới) — nhập từ Google Sheet/Excel, chuẩn hóa để đội sale bán."
        actions={
          <>
            <Link href="/sources/partners/new" className={buttonClass("secondary", "sm")}><Plus className="size-4" /> Thêm đối tác</Link>
            <Link href="/sources/import" className={buttonClass("primary", "sm")}><Upload className="size-4" /> Nhập dữ liệu</Link>
          </>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Tin trống" value={totals.available} tone="good" href="/sources?tab=listings&status=available" />
        <StatCard label="Sắp trống" value={totals.soon} href="/sources?tab=listings&status=soon" />
        <StatCard label="Đối tác" value={active.length} href="/sources" />
        <StatCard label="Lâu chưa cập nhật" value={staleCount} tone={staleCount ? "warn" : "default"} hint="> 14 ngày" href="/sources" />
      </div>
      <TabLinks
        items={[
          { href: tabHref("partners"), label: `Đối tác (${active.length})`, active: tab === "partners" },
          { href: tabHref("listings"), label: "Tin phòng", active: tab === "listings" },
          { href: tabHref("imports"), label: "Lịch sử nhập", active: tab === "imports" },
        ]}
      />
      {tab === "partners" && (
        <PartnersTab rows={showArchived ? partners : active} archivedCount={partners.length - active.length} showArchived={showArchived} />
      )}
      {tab === "listings" && listingsData && <ListingsTab sp={sp} partners={partners} {...listingsData} />}
      {tab === "imports" && batches && <ImportsTab rows={batches} />}
    </>
  );
}

function PartnersTab({ rows, archivedCount, showArchived }: { rows: Awaited<ReturnType<typeof listPartners>>; archivedCount: number; showArchived: boolean }) {
  return (
    <Card>
      {rows.length === 0 ? (
        <EmptyState
          title="Chưa có đối tác nào"
          description="Thêm đối tác (chủ nhà, chuỗi CHDV, môi giới) rồi dán Google Sheet phòng trống của họ."
          action={<Link href="/sources/partners/new" className={buttonClass("primary", "sm")}><Plus className="size-4" /> Thêm đối tác</Link>}
        />
      ) : (
        <PartnersTable rows={rows} />
      )}
      {archivedCount > 0 && (
        <div className="border-t border-slate-100 px-4 py-2 text-sm">
          <Link href={showArchived ? "/sources" : "/sources?archived=1"} className="text-slate-500 hover:text-slate-800">
            {showArchived ? "Ẩn đối tác đã lưu trữ" : `Hiện ${archivedCount} đối tác đã lưu trữ`}
          </Link>
        </div>
      )}
    </Card>
  );
}

async function loadListings(user: Parameters<typeof listListings>[0], sp: SearchParams) {
  const statusRaw = first(sp.status);
  const status = (STATUS_FILTERS as readonly string[]).includes(statusRaw ?? "") ? (statusRaw as ListingStatus | "active") : undefined;
  const filter = {
    partnerId: first(sp.partnerId),
    status,
    district: first(sp.district),
    priceMin: parseMoney(first(sp.priceMin)) ?? undefined,
    priceMax: parseMoney(first(sp.priceMax)) ?? undefined,
    q: first(sp.q),
    page: Math.max(1, Number(first(sp.page)) || 1),
  };
  const [res, districts] = await Promise.all([listListings(user, filter), listingDistricts(user)]);
  return { filter, res, districts };
}

function ListingsTab({ sp, partners, filter, res, districts }: { sp: SearchParams; partners: Awaited<ReturnType<typeof listPartners>> } & Awaited<ReturnType<typeof loadListings>>) {
  const qs = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams({ tab: "listings" });
    const merged: Record<string, string | number | undefined> = {
      partnerId: filter.partnerId, status: filter.status, district: filter.district, priceMin: first(sp.priceMin), priceMax: first(sp.priceMax), q: filter.q, ...over,
    };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") p.set(k, String(v));
    return `/sources?${p}`;
  };
  const hasFilter = !!(filter.partnerId || filter.status || filter.district || filter.priceMin || filter.priceMax || filter.q);
  return (
    <>
      <form method="get" action="/sources" className="mb-4 grid grid-cols-2 gap-2 lg:flex lg:flex-wrap lg:items-center">
        <input type="hidden" name="tab" value="listings" />
        <Input name="q" defaultValue={filter.q ?? ""} placeholder="Tìm mã, địa chỉ (không dấu)..." aria-label="Tìm" className="col-span-2 lg:w-64" />
        <AutoSubmitSelect name="partnerId" defaultValue={filter.partnerId ?? ""} aria-label="Đối tác" className="col-span-2 lg:w-56">
          <option value="">Tất cả đối tác</option>
          {partners.map((p) => <option key={p.id} value={p.id}>{p.name}{p.archivedAt ? " (lưu trữ)" : ""}</option>)}
        </AutoSubmitSelect>
        <AutoSubmitSelect name="status" defaultValue={filter.status ?? ""} aria-label="Trạng thái" className="lg:w-40">
          <option value="">Mọi trạng thái</option>
          <option value="active">Đang bán (trống + sắp trống)</option>
          {Object.entries(LISTING_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </AutoSubmitSelect>
        <AutoSubmitSelect name="district" defaultValue={filter.district ?? ""} aria-label="Quận" className="lg:w-40">
          <option value="">Mọi quận</option>
          {districts.map((d) => <option key={d} value={d}>{d}</option>)}
        </AutoSubmitSelect>
        <Input name="priceMin" defaultValue={first(sp.priceMin) ?? ""} placeholder="Giá từ (3tr)" aria-label="Giá từ" className="lg:w-32" />
        <Input name="priceMax" defaultValue={first(sp.priceMax) ?? ""} placeholder="đến (6tr)" aria-label="Giá đến" className="lg:w-32" />
        <button className={buttonClass("secondary", "md")}><Filter className="size-4" /> Lọc</button>
        {hasFilter && <Link href="/sources?tab=listings" className={buttonClass("ghost", "md")}>Xóa lọc</Link>}
      </form>
      <Card>
        <div className="border-b border-slate-100 px-4 py-2 text-sm text-slate-500">{res.count} tin · đổi giá/trạng thái ngay trên bảng</div>
        {res.rows.length === 0 ? (
          <EmptyState title="Không có tin phù hợp" description={hasFilter ? "Thử đổi bộ lọc." : "Nhập dữ liệu từ sheet của đối tác để có tin."} />
        ) : (
          <ListingsTable rows={res.rows} />
        )}
        {res.pages > 1 && (
          <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-sm">
            <span className="text-slate-500">Trang {res.page}/{res.pages}</span>
            <div className="flex gap-2">
              {res.page > 1 && <Link href={qs({ page: res.page - 1 })} className={buttonClass("secondary", "sm")}>‹ Trước</Link>}
              {res.page < res.pages && <Link href={qs({ page: res.page + 1 })} className={buttonClass("secondary", "sm")}>Sau ›</Link>}
            </div>
          </div>
        )}
      </Card>
    </>
  );
}

function ImportsTab({ rows }: { rows: Awaited<ReturnType<typeof listBatches>> }) {
  return (
    <Card>
      {rows.length === 0 ? (
        <EmptyState title="Chưa có lần nhập nào" action={<Link href="/sources/import" className={buttonClass("primary", "sm")}>Nhập dữ liệu</Link>} />
      ) : (
        <BatchesTable rows={rows} />
      )}
    </Card>
  );
}
