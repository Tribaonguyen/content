import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Upload } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { Badge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, InfoList, PageHeader, StatCard } from "@/components/ui/Page";
import { first, isUuid, type SearchParams } from "@/modules/sources/logic";
import { getPartner, listBatches, listListings } from "@/modules/sources/queries";
import { archivePartnerAction, updatePartnerAction } from "@/modules/sources/actions";
import { PartnerForm } from "@/modules/sources/components/PartnerForm";
import { ActionButton } from "@/modules/sources/components/client-utils";
import { Freshness } from "@/modules/sources/components/badges";
import { BatchesTable, ListingsTable } from "@/modules/sources/components/tables";

export const metadata = { title: "Đối tác nguồn nhà" };

export default async function PartnerPage(props: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("source.manage");
  const { id } = await props.params;
  if (!isUuid(id)) notFound();
  const sp = await props.searchParams;
  const partner = await getPartner(user, id);
  if (!partner) notFound();
  const showAll = first(sp.all) === "1";
  const [listings, batches] = await Promise.all([
    listListings(user, { partnerId: id, status: showAll ? undefined : "active", pageSize: 200 }),
    listBatches(user, { partnerId: id, limit: 10 }),
  ]);
  const archived = !!partner.archivedAt;

  return (
    <>
      <PageHeader
        title={<>{partner.name} {archived && <Badge className="align-middle">Đã lưu trữ</Badge>}</>}
        description={<span className="inline-flex flex-wrap items-center gap-2">Cập nhật gần nhất: <Freshness date={partner.freshness} stale={partner.stale} /></span>}
        back={{ href: "/sources", label: "Nguồn nhà ngoài" }}
        actions={!archived && <Link href={`/sources/import?partnerId=${id}`} className={buttonClass("primary", "sm")}><Upload className="size-4" /> Nhập dữ liệu</Link>}
      />
      {first(sp.created) && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Đã thêm đối tác. Bấm <Link href={`/sources/import?partnerId=${id}`} className="font-semibold underline">Nhập dữ liệu</Link> để đưa phòng trống vào hệ thống.
        </div>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Trống" value={partner.stats.available} tone="good" />
        <StatCard label="Sắp trống" value={partner.stats.soon} />
        <StatCard label="Đã cho thuê" value={partner.stats.rented} />
        <StatCard label="Ngừng bán" value={partner.stats.inactive} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader
              title={showAll ? `Tất cả tin (${listings.count})` : `Tin đang bán (${listings.count})`}
              actions={<Link href={showAll ? `/sources/partners/${id}` : `/sources/partners/${id}?all=1`} className="text-sm text-brand-700 hover:underline">{showAll ? "Chỉ tin đang bán" : "Xem cả tin đã thuê/ngừng"}</Link>}
            />
            {listings.rows.length === 0 ? (
              <EmptyState title="Chưa có tin" description="Nhập dữ liệu từ sheet của đối tác." action={!archived ? <Link href={`/sources/import?partnerId=${id}`} className={buttonClass("secondary", "sm")}>Nhập dữ liệu</Link> : undefined} />
            ) : (
              <ListingsTable rows={listings.rows} showPartner={false} />
            )}
            {listings.count > listings.rows.length && (
              <p className="border-t border-slate-100 px-4 py-2 text-sm"><Link href={`/sources?tab=listings&partnerId=${id}`} className="text-brand-700 hover:underline">Xem toàn bộ {listings.count} tin</Link></p>
            )}
          </Card>
          <Card>
            <CardHeader title="Lịch sử nhập" />
            {batches.length === 0 ? <EmptyState title="Chưa nhập lần nào" className="py-6" /> : <BatchesTable rows={batches} showPartner={false} />}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Thông tin" />
            <CardBody>
              <InfoList
                className="sm:grid-cols-1"
                items={[
                  { label: "Liên hệ", value: [partner.contactName, partner.phone].filter(Boolean).join(" · ") || "—" },
                  { label: "Zalo", value: partner.zalo ?? "—" },
                  { label: "Hoa hồng mặc định", value: [partner.defaultCommissionText, partner.defaultCommissionPct != null ? `(ước tính ${partner.defaultCommissionPct}%)` : null].filter(Boolean).join(" ") || "—" },
                  {
                    label: "Sheet gốc",
                    value: partner.sheetUrl ? <a href={partner.sheetUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">Mở Google Sheet <ExternalLink className="size-3.5" /></a> : "—",
                  },
                  { label: "Chính sách", value: partner.policyNote ? <span className="whitespace-pre-line">{partner.policyNote}</span> : "—" },
                ]}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Sửa thông tin" />
            <CardBody>
              <PartnerForm
                action={updatePartnerAction}
                initial={{
                  id: partner.id, name: partner.name, contactName: partner.contactName, phone: partner.phone, zalo: partner.zalo,
                  sheetUrl: partner.sheetUrl, defaultCommissionText: partner.defaultCommissionText, defaultCommissionPct: partner.defaultCommissionPct,
                  policyNote: partner.policyNote, note: partner.note,
                }}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={archived ? "Khôi phục" : "Lưu trữ đối tác"} description={archived ? "Tin của đối tác sẽ hiện lại trong kho bán." : "Ẩn đối tác và toàn bộ tin khỏi kho bán. Dữ liệu được giữ nguyên."} />
            <CardBody>
              <ActionButton
                action={archivePartnerAction}
                fields={{ partnerId: id, archived: archived ? "0" : "1" }}
                variant={archived ? "secondary" : "danger"}
                confirmText={archived ? undefined : "Lưu trữ đối tác này? Tin của đối tác sẽ không còn trong kho bán."}
              >
                {archived ? "Khôi phục đối tác" : "Lưu trữ đối tác"}
              </ActionButton>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
