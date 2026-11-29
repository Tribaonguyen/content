import Link from "next/link";
import { FileSignature, Plus, Phone, ChevronRight, Users } from "lucide-react";
import type { BuildingSectionProps, DashboardWidgetProps, RoomSectionProps } from "@/core/modules";
import { can } from "@/core/auth/session";
import { CONTRACT_STATUS, DEPOSIT_STATUS } from "@/core/labels";
import { formatDate, formatVND } from "@/core/format";
import { EmptyState, StatCard } from "@/components/ui/Page";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, LabelBadge } from "@/components/ui/Badge";
import { getBuildingAttention, getDashboardAttention, getRoomContracts } from "../queries";
import { DaysLeftBadge, NoticeBadge } from "./bits";

type AttentionItem = Awaited<ReturnType<typeof getDashboardAttention>>["top"][number];

function AttentionList({ items, showBuilding }: { items: AttentionItem[]; showBuilding?: boolean }) {
  return (
    <ul className="-mx-4 divide-y divide-slate-100 sm:-mx-5">
      {items.map((it) => (
        <li key={it.id}>
          <Link href={`/contracts/${it.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900">
                {showBuilding ? `${it.buildingCode} · ` : ""}Phòng {it.roomCode} — {it.tenantName}
              </p>
              <p className="text-xs text-slate-500">
                {it.notice
                  ? `Báo trả ${formatDate(it.noticeDate)}${it.availableFrom ? ` · dự kiến trả ${formatDate(it.availableFrom)}` : ""}`
                  : `Hết hạn ${formatDate(it.endDate)}`}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              {it.notice ? <NoticeBadge /> : <DaysLeftBadge days={it.daysLeft} />}
            </div>
            <ChevronRight className="size-4 shrink-0 text-slate-300" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Trang phòng: HĐ đang hiệu lực + người ở + lịch sử 5 HĐ gần nhất. */
export async function RoomContractsSection({ roomId, user }: RoomSectionProps) {
  const data = await getRoomContracts(user, roomId);
  if (!data) return null;
  const { active, history, room } = data;
  const canManage = can(user, "contract.manage");
  const canTenant = can(user, "tenant.view");

  return (
    <div className="space-y-5">
      {active ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-base font-semibold text-slate-900">
                {canTenant ? <Link href={`/tenants/${active.tenantId}`} className="hover:text-brand-700">{active.tenantName}</Link> : active.tenantName}
              </p>
              {active.tenantPhone && (
                <p className="flex items-center gap-1 text-sm text-slate-600"><Phone className="size-3.5" /> {active.tenantPhone}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <DaysLeftBadge days={active.daysLeft} />
              {active.noticeDate ? <NoticeBadge /> : <Badge tone="green">Chưa báo trả</Badge>}
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-slate-500">Thời hạn</dt><dd className="font-medium">{formatDate(active.startDate)} → {formatDate(active.endDate)}</dd></div>
            <div><dt className="text-xs text-slate-500">Tiền phòng</dt><dd className="font-medium tabular-nums">{formatVND(active.rentAmount)}</dd></div>
            <div><dt className="text-xs text-slate-500">Cọc</dt><dd className="font-medium tabular-nums">{formatVND(active.depositAmount)} <LabelBadge map={DEPOSIT_STATUS} value={active.depositStatus} /></dd></div>
            <div><dt className="text-xs text-slate-500">Báo trả</dt><dd className="font-medium">{active.noticeDate ? `${formatDate(active.noticeDate)}${room.availableFrom ? ` · trả ${formatDate(room.availableFrom)}` : ""}` : "—"}</dd></div>
          </dl>
          {active.members.length > 0 && (
            <p className="flex flex-wrap items-center gap-1.5 text-sm text-slate-600">
              <Users className="size-4 text-slate-400" /> {active.occupants} người ở:
              {active.members.map((m, i) => (
                <span key={m.tenantId}>
                  {canTenant ? <Link href={`/tenants/${m.tenantId}`} className="hover:text-brand-700">{m.fullName}</Link> : m.fullName}
                  {m.tempResidenceStatus === "chua_dang_ky" && <span className="text-xs text-red-600"> (chưa tạm trú)</span>}
                  {i < active.members.length - 1 ? "," : ""}
                </span>
              ))}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <ButtonLink href={`/contracts/${active.id}`} variant="secondary" size="sm"><FileSignature className="size-4" /> {active.code}</ButtonLink>
            {canManage && <ButtonLink href={`/contracts/${active.id}/checkout`} variant="ghost" size="sm">Trả phòng</ButtonLink>}
          </div>
        </div>
      ) : (
        <EmptyState
          className="py-6"
          title="Phòng chưa có hợp đồng hiệu lực"
          description={room.archivedAt ? "Phòng đã ngưng sử dụng." : "Lập hợp đồng khi khách cọc hoặc nhận phòng."}
          action={canManage && !room.archivedAt ? <ButtonLink href={`/contracts/new?roomId=${room.id}`}><Plus className="size-4" /> Lập hợp đồng</ButtonLink> : undefined}
        />
      )}

      {history.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Lịch sử hợp đồng gần nhất</p>
          <ul className="-mx-4 divide-y divide-slate-100 sm:-mx-5">
            {history.map((h) => (
              <li key={h.id}>
                <Link href={`/contracts/${h.id}`} className="flex items-center justify-between gap-2 px-4 py-2 text-sm hover:bg-slate-50 sm:px-5">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-slate-800">{h.tenantName}</span>
                    <span className="text-xs text-slate-500">{formatDate(h.startDate)} → {formatDate(h.moveOutDate ?? h.endDate)} · {formatVND(h.rentAmount)}</span>
                  </span>
                  <LabelBadge map={CONTRACT_STATUS} value={h.status} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Trang tòa: HĐ sắp hết hạn 30 ngày & khách đã báo trả. */
export async function BuildingAttentionSection({ buildingId, user }: BuildingSectionProps) {
  const items = await getBuildingAttention(user, buildingId);
  if (!items) return null;
  if (items.length === 0) {
    return <EmptyState className="py-6" title="Không có hợp đồng cần chú ý" description="Không có HĐ hết hạn trong 30 ngày hoặc khách báo trả." />;
  }
  const notice = items.filter((i) => i.notice).length;
  const expiring = items.filter((i) => i.expiring).length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href={`/contracts?buildingId=${buildingId}&flag=exp30`} className="rounded-full bg-orange-50 px-3 py-1 font-medium text-orange-700 ring-1 ring-orange-200 hover:bg-orange-100">
          {expiring} sắp hết hạn
        </Link>
        <Link href={`/contracts?buildingId=${buildingId}&flag=notice`} className="rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100">
          {notice} đã báo trả
        </Link>
      </div>
      <AttentionList items={items.slice(0, 10)} />
      {items.length > 10 && (
        <Link href={`/contracts?buildingId=${buildingId}&flag=exp30`} className="block text-sm font-medium text-brand-700 hover:underline">Xem tất cả →</Link>
      )}
    </div>
  );
}

/** Tổng quan: số HĐ sắp hết hạn, khách báo trả, khách chưa đăng ký tạm trú + top 5 cần xử lý. */
export async function DashboardAttentionWidget({ user }: DashboardWidgetProps) {
  const d = await getDashboardAttention(user);
  const canTenant = can(user, "tenant.view");
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <StatCard label="Hết hạn ≤30 ngày" value={d.expiring} tone={d.expiring ? "warn" : "good"} href="/contracts?flag=exp30" />
        <StatCard label="Khách báo trả" value={d.notice} tone={d.notice ? "warn" : "default"} href="/contracts?flag=notice" />
        {canTenant ? (
          <StatCard label="Chưa tạm trú" value={d.tempMissing} tone={d.tempMissing ? "bad" : "good"} href="/tenants?status=renting&temp=chua_dang_ky" />
        ) : (
          <StatCard label="Chưa tạm trú" value="—" />
        )}
      </div>
      {d.top.length === 0 ? (
        <p className="text-sm text-slate-500">Không có hợp đồng nào cần xử lý trong 30 ngày tới.</p>
      ) : (
        <AttentionList items={d.top} showBuilding />
      )}
    </div>
  );
}
