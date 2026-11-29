import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { formatDateTime } from "@/core/format";
import { IMPORT_SOURCE } from "@/core/labels";
import { buttonClass } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, PageHeader } from "@/components/ui/Page";
import { cn } from "@/components/ui/cn";
import { IMPORT_ACTION, first, isUuid, type SearchParams } from "@/modules/sources/logic";
import { countActions, type ImportAction } from "@/modules/sources/normalize";
import { getBatch } from "@/modules/sources/queries";
import { cancelImportAction, commitImportAction } from "@/modules/sources/actions";
import { ActionButton } from "@/modules/sources/components/client-utils";
import { MappingForm } from "@/modules/sources/components/BatchForms";
import { ImportRowCard } from "@/modules/sources/components/ImportRows";
import { BatchStatusBadge } from "@/modules/sources/components/badges";

export const metadata = { title: "Xem trước lần nhập" };

const PAGE = 100;
const ACTIONS: ImportAction[] = ["create", "update", "skip", "review"];
const COUNTER_TONE: Record<ImportAction, string> = {
  create: "text-emerald-700", update: "text-blue-700", skip: "text-slate-500", review: "text-amber-700",
};

export default async function ImportBatchPage(props: { params: Promise<{ batchId: string }>; searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("source.manage");
  const { batchId } = await props.params;
  if (!isUuid(batchId)) notFound();
  const sp = await props.searchParams;
  const data = await getBatch(user, batchId);
  if (!data) notFound();
  const { batch, partner, meta, rows } = data;
  const preview = batch.status === "preview";
  const stats = countActions(rows);
  const showRaw = first(sp.show);
  const show = ACTIONS.includes(showRaw as ImportAction) ? (showRaw as ImportAction) : undefined;
  const filtered = show ? rows.filter((r) => r.action === show) : rows;
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const page = Math.min(pages, Math.max(1, Number(first(sp.page)) || 1));
  const visible = filtered.slice((page - 1) * PAGE, page * PAGE);
  const href = (o: { show?: string; page?: number }) => {
    const p = new URLSearchParams();
    if (o.show) p.set("show", o.show);
    if (o.page && o.page > 1) p.set("page", String(o.page));
    const q = p.toString();
    return `/sources/import/${batchId}${q ? `?${q}` : ""}`;
  };
  const importable = stats.create + stats.update;
  const confirmText = [
    `Xác nhận nhập cho "${partner?.name ?? ""}": ${stats.create} tin mới, ${stats.update} cập nhật.`,
    stats.review ? `${stats.review} dòng cần duyệt sẽ KHÔNG được nhập.` : "",
    batch.markMissingRented ? "Tin cũ không có trong file sẽ chuyển thành Đã cho thuê." : "",
  ].filter(Boolean).join("\n");

  return (
    <>
      <PageHeader
        title={preview ? "Xem trước lần nhập" : "Lần nhập dữ liệu"}
        back={partner ? { href: `/sources/partners/${partner.id}`, label: partner.name } : { href: "/sources?tab=imports", label: "Lịch sử nhập" }}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <BatchStatusBadge status={batch.status} />
            <span>{IMPORT_SOURCE[batch.sourceType] ?? batch.sourceType}{batch.sourceName ? ` · ${batch.sourceName}` : ""}</span>
            <span>· {formatDateTime(batch.createdAt)}{data.createdByName ? ` · ${data.createdByName}` : ""}</span>
          </span>
        }
      />

      {batch.status === "committed" && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <span>
            Đã nhập lúc {formatDateTime(batch.committedAt)}: <b>{batch.createdCount}</b> tin mới · <b>{batch.updatedCount}</b> cập nhật · {batch.skippedCount} bỏ qua · {batch.reviewCount} chưa nhập.{" "}
            {partner && <Link href={`/sources/partners/${partner.id}`} className="font-semibold underline">Xem tin của đối tác</Link>}
          </span>
        </div>
      )}
      {batch.status === "cancelled" && (
        <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">Lần nhập này đã bị hủy — không ghi gì vào danh sách tin.</div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Link href={href({})} className={cn("rounded-xl border bg-white p-3 shadow-sm", !show ? "border-brand-500 ring-1 ring-brand-500" : "border-slate-200 hover:border-slate-300")}>
          <p className="text-xs uppercase tracking-wide text-slate-500">Tổng</p>
          <p className="text-2xl font-bold tabular-nums">{stats.total}</p>
        </Link>
        {ACTIONS.map((a) => (
          <Link key={a} href={href({ show: a })} className={cn("rounded-xl border bg-white p-3 shadow-sm", show === a ? "border-brand-500 ring-1 ring-brand-500" : "border-slate-200 hover:border-slate-300")}>
            <p className="text-xs uppercase tracking-wide text-slate-500">{IMPORT_ACTION[a].label}</p>
            <p className={cn("text-2xl font-bold tabular-nums", COUNTER_TONE[a])}>{stats[a]}</p>
          </Link>
        ))}
      </div>

      {preview && (
        <Card className="mb-4">
          <CardBody className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1 text-sm text-slate-600">
              {stats.review > 0 ? (
                <p><b className="text-amber-700">{stats.review} dòng cần duyệt</b> sẽ không được nhập — sửa nhanh từng dòng hoặc chỉnh mapping cột bên dưới.</p>
              ) : (
                <p>Dữ liệu đã sẵn sàng. Kiểm tra nhanh rồi bấm xác nhận.</p>
              )}
              {batch.markMissingRented && <p className="mt-1 text-amber-800">Đang bật: tin cũ của đối tác không có trong file → Đã cho thuê.</p>}
            </div>
            <ActionButton action={commitImportAction} fields={{ batchId }} variant="success" confirmText={confirmText} pendingText="Đang nhập...">
              Xác nhận nhập {importable} tin
            </ActionButton>
            <ActionButton action={cancelImportAction} fields={{ batchId }} variant="ghost" confirmText="Hủy lần nhập này?">Hủy</ActionButton>
          </CardBody>
        </Card>
      )}

      {preview && (
        <Card className="mb-4">
          <details open={stats.review > 0 && stats.review === stats.total}>
            <summary className="cursor-pointer list-none px-4 py-3 sm:px-5">
              <span className="text-base font-semibold text-slate-900">Mapping cột</span>
              <span className="ml-2 text-sm text-slate-500">
                Header dòng {meta.headerRow + 1} · {meta.columns.filter((c) => c.field).length}/{meta.columns.length} cột được nhận diện — bấm để chỉnh
              </span>
            </summary>
            <div className="border-t border-slate-100 px-4 py-4 sm:px-5">
              {(meta.building.title || meta.building.addressRaw || meta.building.contact) && (
                <div className="mb-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                  <p className="font-medium text-slate-800">Thông tin tòa đọc từ phía trên bảng</p>
                  {meta.building.title && <p>{meta.building.title}</p>}
                  {meta.building.addressRaw && <p>Địa chỉ: {meta.building.addressRaw}</p>}
                  {meta.building.contact && <p>Liên hệ: {meta.building.contact}</p>}
                  {meta.building.mapUrl && <p className="truncate">Bản đồ: {meta.building.mapUrl}</p>}
                </div>
              )}
              <MappingForm
                key={JSON.stringify([meta.headerOverride, meta.overrides, meta.options])}
                batchId={batchId}
                columns={meta.columns}
                headerRow={meta.headerRow}
                headerOverride={meta.headerOverride}
                includeRented={meta.options.includeRented}
                markMissingRented={batch.markMissingRented}
                defaultRoomType={meta.options.defaultRoomType}
                editCount={Object.keys(meta.edits).length}
              />
            </div>
          </details>
        </Card>
      )}

      <Card>
        <CardHeader title={`${show ? IMPORT_ACTION[show].label : "Tất cả dòng"} (${filtered.length})`} description="Mỗi dòng = 1 phòng (ô “501, G03” đã tách). Bấm “Dữ liệu gốc” để đối chiếu." />
        {visible.length === 0 ? (
          <EmptyState title="Không có dòng nào" className="py-8" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((r) => <ImportRowCard key={r.id} row={r} editable={preview} />)}
          </ul>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-sm">
            <span className="text-slate-500">Trang {page}/{pages}</span>
            <div className="flex gap-2">
              {page > 1 && <Link href={href({ show, page: page - 1 })} className={buttonClass("secondary", "sm")}>‹ Trước</Link>}
              {page < pages && <Link href={href({ show, page: page + 1 })} className={buttonClass("secondary", "sm")}>Sau ›</Link>}
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
