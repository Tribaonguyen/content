import Link from "next/link";
import { ArrowRight, CircleCheck, Coins, NotebookPen, Plus, Siren } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Page";
import { cn } from "@/components/ui/cn";
import { can } from "@/core/auth/session";
import { canAccessBuilding } from "@/core/scope";
import { LOG_SEVERITY } from "@/core/labels";
import { formatVND, periodLabel } from "@/core/format";
import type { BuildingSectionProps, DashboardWidgetProps, RoomSectionProps } from "@/core/modules";
import { costThisMonth, countUnresolved, listRecent, listUnresolved, type LogListItem } from "../queries";
import { SEVERITIES_DESC, sortUnresolved } from "../logic";
import { CompactEntry } from "./EntryCard";
import { SEVERITY_DOT, SEVERITY_TEXT } from "./shared";

function OpenIssues({ items, now }: { items: LogListItem[]; now: Date }) {
  if (items.length === 0) return null;
  return (
    <div className="rounded-xl border border-red-200 bg-red-50/60 p-2">
      <p className="flex items-center gap-1.5 px-2 pt-1 text-sm font-semibold text-red-800">
        <Siren className="size-4" aria-hidden /> {items.length} việc chưa xử lý xong
      </p>
      <ul className="mt-1 divide-y divide-red-100">
        {sortUnresolved(items).map((it) => <CompactEntry key={it.id} item={it} now={now} showBuilding={false} />)}
      </ul>
    </div>
  );
}

function RecentList({ items, now, emptyText }: { items: LogListItem[]; now: Date; emptyText: string }) {
  if (items.length === 0) return <EmptyState title="Chưa có nhật ký" description={emptyText} className="py-6" />;
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((it) => <CompactEntry key={it.id} item={it} now={now} />)}
    </ul>
  );
}

/** Khối "Nhật ký phòng" trên /rooms/[id]. */
export async function RoomLogSection({ roomId, buildingId, user }: RoomSectionProps) {
  if (!(await canAccessBuilding(user, buildingId))) return null;
  const now = new Date();
  const [open, recent] = await Promise.all([
    listUnresolved(user, { roomId }, 20),
    listRecent(user, { roomId }, 10),
  ]);
  const openIds = new Set(open.map((x) => x.id));
  const rest = recent.filter((x) => !openIds.has(x.id));
  return (
    <div className="space-y-3">
      <OpenIssues items={open} now={now} />
      {open.length === 0 && recent.length > 0 && (
        <p className="flex items-center gap-1.5 text-sm text-emerald-700"><CircleCheck className="size-4" aria-hidden /> Không có sự cố tồn đọng</p>
      )}
      {(rest.length > 0 || open.length === 0) && (
        <RecentList items={rest} now={now} emptyText="Sự cố, bảo trì, kiểm tra và lịch sử nhận/trả phòng sẽ hiện ở đây." />
      )}
      <div className="flex flex-wrap gap-2">
        {can(user, "logbook.write") && (
          <ButtonLink href={`/logbook/new?buildingId=${buildingId}&roomId=${roomId}`} size="md" className="flex-1 sm:flex-none">
            <Plus className="size-4" aria-hidden /> Ghi nhật ký
          </ButtonLink>
        )}
        <ButtonLink href={`/logbook?roomId=${roomId}`} variant="secondary" size="md" className="flex-1 sm:flex-none">
          Xem tất cả <ArrowRight className="size-4" aria-hidden />
        </ButtonLink>
      </div>
    </div>
  );
}

/** Khối "Nhật ký tòa nhà" trên /buildings/[id]. */
export async function BuildingLogSection({ buildingId, user }: BuildingSectionProps) {
  if (!(await canAccessBuilding(user, buildingId))) return null;
  const now = new Date();
  const [open, recent] = await Promise.all([
    listUnresolved(user, { buildingId }, 30),
    listRecent(user, { buildingId }, 8),
  ]);
  return (
    <div className="space-y-3">
      <OpenIssues items={open} now={now} />
      {open.length === 0 && (
        <p className="flex items-center gap-1.5 text-sm text-emerald-700"><CircleCheck className="size-4" aria-hidden /> Không có sự cố tồn đọng</p>
      )}
      <div>
        <p className="px-2 text-xs font-medium uppercase tracking-wide text-slate-400">Gần đây</p>
        <RecentList items={recent} now={now} emptyText="Chưa có nhật ký nào cho tòa nhà này." />
      </div>
      <div className="flex flex-wrap gap-2">
        {can(user, "logbook.write") && (
          <ButtonLink href={`/logbook/new?buildingId=${buildingId}`} size="md" className="flex-1 sm:flex-none">
            <Plus className="size-4" aria-hidden /> Ghi nhật ký
          </ButtonLink>
        )}
        <ButtonLink href={`/logbook?buildingId=${buildingId}`} variant="secondary" size="md" className="flex-1 sm:flex-none">
          Xem tất cả <ArrowRight className="size-4" aria-hidden />
        </ButtonLink>
      </div>
    </div>
  );
}

/** Widget "Sự cố cần xử lý" trên trang tổng quan. */
export async function IncidentsWidget({ user }: DashboardWidgetProps) {
  const now = new Date();
  const [counts, oldest, cost] = await Promise.all([
    countUnresolved(user),
    listUnresolved(user, {}, 5),
    costThisMonth(user, now),
  ]);
  const total = SEVERITIES_DESC.reduce((a, s) => a + counts[s].open + counts[s].in_progress, 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-2">
        {SEVERITIES_DESC.map((s) => {
          const c = counts[s];
          const n = c.open + c.in_progress;
          return (
            <Link
              key={s}
              href={`/logbook?status=unresolved&severity=${s}`}
              className="rounded-lg border border-slate-200 p-2 text-center transition-colors hover:border-slate-300 hover:bg-slate-50"
            >
              <p className="flex items-center justify-center gap-1 text-[11px] font-medium text-slate-500">
                <span className={cn("size-1.5 rounded-full", SEVERITY_DOT[s])} aria-hidden />{LOG_SEVERITY[s].label}
              </p>
              <p className={cn("text-xl font-bold tabular-nums", n > 0 ? SEVERITY_TEXT[s] : "text-slate-300")}>{n}</p>
              <p className="text-[10px] leading-tight text-slate-500">{c.open} chờ · {c.in_progress} đang làm</p>
            </Link>
          );
        })}
      </div>

      {total === 0 ? (
        <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
          <CircleCheck className="size-4 shrink-0" aria-hidden /> Không có sự cố tồn đọng trong phạm vi của bạn.
        </p>
      ) : (
        <div>
          <p className="px-2 text-xs font-medium uppercase tracking-wide text-slate-400">Mở lâu nhất</p>
          <ul className="divide-y divide-slate-100">
            {oldest.map((it) => <CompactEntry key={it.id} item={it} now={now} showBuilding />)}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <p className="flex items-center gap-1.5 text-sm text-slate-600">
          <Coins className="size-4 text-slate-400" aria-hidden />
          Chi phí sửa chữa {periodLabel(cost.period).toLowerCase()}: <b className="tabular-nums text-slate-900">{formatVND(cost.total)}</b>
        </p>
        <Link href="/logbook?status=open" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          <NotebookPen className="size-4" aria-hidden /> Sự cố chưa xử lý <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
