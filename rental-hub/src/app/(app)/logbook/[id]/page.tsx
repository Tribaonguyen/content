import Link from "next/link";
import { notFound } from "next/navigation";
import { Bot, Building2, CheckCircle2, CircleDot, DoorOpen, ExternalLink, Hourglass, Images, Lock, Phone, UserRound } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { PageHeader, InfoList } from "@/components/ui/Page";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge, LabelBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { LOG_CATEGORY, LOG_SEVERITY, LOG_STATUS } from "@/core/labels";
import { ROLE_LABELS } from "@/core/permissions";
import { formatDateTime, formatVND } from "@/core/format";
import { attachmentUrl } from "@/core/storage";
import { WORKFLOW_REF_TYPE, formatAge, incidentAgeDays, refLink } from "@/modules/logbook/logic";
import { getLogEntry, listEntryPhotos, listWorkflowEvents } from "@/modules/logbook/queries";
import { canAddPhotos } from "@/modules/logbook/service";
import { CategoryIcon } from "@/modules/logbook/components/shared";
import { PhotoGallery } from "@/modules/logbook/components/PhotoGallery";
import { AddPhotosForm, WorkflowPanel } from "@/modules/logbook/components/WorkflowPanel";

export const metadata = { title: "Chi tiết nhật ký" };

type HistoryItem = { key: string; title: string; at: Date; by: string | null; note?: string | null; tone: "gray" | "amber" | "green" | "blue" };

export default async function LogEntryDetailPage(props: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("logbook.view");
  const { id } = await props.params;
  const d = await getLogEntry(user, id); // lọc theo phạm vi; ngoài phạm vi → null
  if (!d || d.entry.refType === WORKFLOW_REF_TYPE) notFound();
  const e = d.entry;

  const [photos, events] = await Promise.all([listEntryPhotos(user, e.id), listWorkflowEvents(user, e.id)]);
  const now = new Date();
  const unresolved = e.status === "open" || e.status === "in_progress";
  const canResolve = !e.isSystem && e.status !== null && can(user, "logbook.resolve");
  const mayAddPhotos = canAddPhotos(user, e);
  const ref = e.isSystem ? refLink(e.refType, e.refId) : null;

  // Lịch xử lý: ghi nhận → các mốc (bắt đầu/hoàn tất/mở lại/thêm ảnh)
  const history: HistoryItem[] = [
    { key: "created", title: e.isSystem ? "Hệ thống ghi nhận" : "Ghi nhận", at: e.createdAt, by: d.createdByName, tone: "blue" },
    ...events.map((ev): HistoryItem => ({
      key: ev.id,
      title: ev.title,
      at: ev.occurredAt,
      by: ev.byName,
      note: ev.content,
      tone: ev.title.startsWith("Hoàn tất") ? "green" : ev.title.startsWith("Mở lại") ? "amber" : "gray",
    })),
  ];
  // Dữ liệu cũ (trước khi có mốc xử lý) đã xử lý nhưng thiếu mốc "Hoàn tất" → dựng từ resolvedAt
  if (e.status === "resolved" && e.resolvedAt && !events.some((ev) => ev.title.startsWith("Hoàn tất"))) {
    history.push({ key: "resolved", title: "Hoàn tất xử lý", at: e.resolvedAt, by: d.resolvedByName, note: e.resolutionNote, tone: "green" });
  }
  const dot = { gray: "bg-slate-300", amber: "bg-amber-500", green: "bg-emerald-500", blue: "bg-blue-500" };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={{ href: e.roomId ? `/logbook?roomId=${e.roomId}` : `/logbook?buildingId=${e.buildingId}`, label: "Nhật ký" }}
        title={
          <span className="flex items-start gap-3">
            <CategoryIcon category={e.category} className="mt-0.5 size-10" />
            <span className="min-w-0">{e.title}</span>
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-1.5">
            <LabelBadge map={LOG_CATEGORY} value={e.category} />
            {!e.isSystem && <LabelBadge map={LOG_SEVERITY} value={e.severity} />}
            <LabelBadge map={LOG_STATUS} value={e.status} />
            {e.isSystem && <Badge tone="gray"><Bot className="size-3" aria-hidden /> Tự động</Badge>}
            <span className="ml-1 text-slate-500">{formatDateTime(e.occurredAt)}</span>
          </span>
        }
      />

      <div className="space-y-4">
        {e.isSystem && (
          <Card className="border-slate-300 bg-slate-50">
            <CardBody className="flex flex-wrap items-center gap-3">
              <Lock className="size-5 shrink-0 text-slate-500" aria-hidden />
              <p className="min-w-0 flex-1 text-sm text-slate-700">
                Nhật ký do hệ thống tự ghi từ thao tác nghiệp vụ — <b>chỉ đọc</b>, không sửa hay xử lý tại đây.
              </p>
              {ref && (
                <ButtonLink href={ref.href} variant="secondary" size="md">
                  <ExternalLink className="size-4" aria-hidden /> {ref.label}
                </ButtonLink>
              )}
            </CardBody>
          </Card>
        )}

        {e.status && (
          <Card className={cn(unresolved && "border-l-4", e.status === "open" && "border-l-red-500", e.status === "in_progress" && "border-l-amber-500")}>
            <CardBody className="space-y-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="flex items-center gap-2">
                  {e.status === "resolved"
                    ? <CheckCircle2 className="size-6 text-emerald-600" aria-hidden />
                    : <CircleDot className={cn("size-6", e.status === "open" ? "text-red-600" : "text-amber-600")} aria-hidden />}
                  <span className="text-lg font-semibold text-slate-900">{LOG_STATUS[e.status].label}</span>
                </div>
                {unresolved && (
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-red-600">
                    <Hourglass className="size-4" aria-hidden /> Mở {formatAge(incidentAgeDays(e.occurredAt, now)).toLowerCase()}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2.5">
                <div className="flex items-center gap-2 text-sm">
                  <UserRound className="size-4 text-slate-400" aria-hidden />
                  <span className="text-slate-500">Người phụ trách:</span>
                  {d.assignedToName ? (
                    <span className="font-medium text-slate-900">
                      {d.assignedToName}
                      {d.assignedToRole && <span className="font-normal text-slate-500"> · {ROLE_LABELS[d.assignedToRole]}</span>}
                    </span>
                  ) : <span className="text-slate-500 italic">Chưa phân công</span>}
                </div>
                {d.assignedToPhone && (
                  <a href={`tel:${d.assignedToPhone}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
                    <Phone className="size-4" aria-hidden /> {d.assignedToPhone}
                  </a>
                )}
              </div>

              {e.status === "resolved" && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-emerald-700">Kết quả xử lý</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{e.resolutionNote || "—"}</p>
                  <p className="mt-2 text-xs text-slate-500">
                    {d.resolvedByName ?? "—"} · {formatDateTime(e.resolvedAt)}
                  </p>
                </div>
              )}

              {canResolve && e.status && <WorkflowPanel key={e.status} id={e.id} status={e.status} cost={e.cost} />}
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader title="Chi tiết" />
          <CardBody className="space-y-4">
            <InfoList
              items={[
                {
                  label: "Tòa nhà",
                  value: (
                    <Link href={`/buildings/${e.buildingId}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                      <Building2 className="size-4" aria-hidden /> {d.buildingCode} · {d.buildingName}
                    </Link>
                  ),
                },
                {
                  label: "Phòng",
                  value: e.roomId ? (
                    <Link href={`/rooms/${e.roomId}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                      <DoorOpen className="size-4" aria-hidden /> Phòng {d.roomCode}
                    </Link>
                  ) : "Cấp tòa nhà",
                },
                { label: "Thời điểm xảy ra", value: formatDateTime(e.occurredAt) },
                { label: "Chi phí", value: e.cost !== null ? formatVND(e.cost) : "—" },
                { label: "Người ghi", value: d.createdByName ?? "Hệ thống" },
                { label: "Ghi lúc", value: formatDateTime(e.createdAt) },
              ]}
            />
            <div>
              <p className="text-xs text-slate-500">Nội dung</p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{e.content || <span className="text-slate-400">Không có mô tả.</span>}</p>
            </div>
          </CardBody>
        </Card>

        {(photos.length > 0 || mayAddPhotos) && (
          <Card>
            <CardHeader
              title={<span className="inline-flex items-center gap-2"><Images className="size-5 text-slate-400" aria-hidden /> Ảnh hiện trường ({photos.length})</span>}
              description={photos.length > 0 ? "Bấm vào ảnh để phóng to" : undefined}
            />
            <CardBody className="space-y-4">
              {photos.length > 0 ? (
                <PhotoGallery
                  photos={photos.map((p) => ({
                    id: p.id,
                    url: attachmentUrl(p.id),
                    caption: `${p.uploadedByName ?? "—"} · ${formatDateTime(p.createdAt)}`,
                    tag: e.status === "resolved" && e.resolvedAt && p.createdAt >= e.resolvedAt ? "Sau xử lý" : undefined,
                  }))}
                />
              ) : (
                <p className="text-sm text-slate-500">Chưa có ảnh nào.</p>
              )}
              {mayAddPhotos && <AddPhotosForm id={e.id} />}
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader title="Lịch xử lý" />
          <CardBody>
            <ol className="relative space-y-4 border-l-2 border-slate-100 pl-5">
              {history.map((h) => (
                <li key={h.key} className="relative">
                  <span className={cn("absolute -left-[27px] top-1 size-3 rounded-full ring-4 ring-white", dot[h.tone])} aria-hidden />
                  <p className="text-sm font-medium text-slate-900">{h.title}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(h.at)} · {h.by ?? "Hệ thống"}</p>
                  {h.note && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{h.note}</p>}
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
