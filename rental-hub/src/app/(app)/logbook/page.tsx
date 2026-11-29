import Link from "next/link";
import { notFound } from "next/navigation";
import { Camera, ChevronDown, Plus } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { canAccessBuilding } from "@/core/scope";
import { PageHeader, EmptyState } from "@/components/ui/Page";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  MAX_PAGES, PAGE_SIZE, dayKeyVN, dayLabel, groupByDay, hasActiveFilters, logbookHref, parseLogFilters,
  type LogFilters,
} from "@/modules/logbook/logic";
import { countUnresolved, getRoomBrief, listLogEntries, listScopedBuildings } from "@/modules/logbook/queries";
import { EntryCard } from "@/modules/logbook/components/EntryCard";
import { FilterBar } from "@/modules/logbook/components/FilterBar";
import { SeverityCounters } from "@/modules/logbook/components/SeverityCounters";

export const metadata = { title: "Nhật ký vận hành" };

export default async function LogbookPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("logbook.view");
  const sp = await props.searchParams;
  const parsed = parseLogFilters(sp);
  if (parsed.invalidId) notFound();
  let filters: LogFilters = parsed.filters;

  // Id ngoài phạm vi → 404 (không tiết lộ dữ liệu tòa/phòng khác)
  if (filters.buildingId && !(await canAccessBuilding(user, filters.buildingId))) notFound();
  const room = filters.roomId ? await getRoomBrief(user, filters.roomId) : null;
  if (filters.roomId && !room) notFound();
  if (room && filters.buildingId !== room.buildingId) filters = { ...filters, buildingId: room.buildingId };

  const limit = PAGE_SIZE * filters.page;
  const [buildings, counts, { items, hasMore }] = await Promise.all([
    listScopedBuildings(user),
    countUnresolved(user, { buildingId: filters.buildingId, roomId: filters.roomId }),
    listLogEntries(user, filters, limit),
  ]);
  const now = new Date();
  const today = dayKeyVN(now);
  const groups = groupByDay(items);
  const building = filters.buildingId ? buildings.find((b) => b.id === filters.buildingId) : undefined;
  const canWrite = can(user, "logbook.write");
  const newHref = room
    ? `/logbook/new?buildingId=${room.buildingId}&roomId=${room.id}`
    : filters.buildingId ? `/logbook/new?buildingId=${filters.buildingId}` : "/logbook/new";
  const counterBase: LogFilters = { buildingId: filters.buildingId, roomId: filters.roomId, hideSystem: false, page: 1 };

  return (
    <>
      <PageHeader
        title="Nhật ký vận hành"
        description={
          room ? `Phòng ${room.code} · ${room.buildingName}`
            : building ? `${building.code} · ${building.name}`
              : "Sự cố, bảo trì, kiểm tra, PCCC, vệ sinh và hoạt động tự động của tòa nhà/phòng"
        }
        actions={canWrite && (
          <ButtonLink href={newHref} size="lg" className="hidden sm:inline-flex">
            <Plus className="size-5" aria-hidden /> Ghi nhật ký
          </ButtonLink>
        )}
      />

      <section aria-label="Việc chưa xong theo mức độ" className="mb-5">
        <SeverityCounters
          counts={counts}
          activeSeverity={filters.status === "unresolved" ? filters.severity : undefined}
          hrefFor={(s) => logbookHref(counterBase, { status: "unresolved", severity: s })}
        />
      </section>

      <Card className="mb-5 p-4">
        <FilterBar filters={filters} buildings={buildings} room={room} />
      </Card>

      {items.length === 0 ? (
        <Card>
          <EmptyState
            title={hasActiveFilters(filters) ? "Không có nhật ký phù hợp bộ lọc" : "Chưa có nhật ký nào"}
            description={hasActiveFilters(filters)
              ? "Thử bỏ bớt bộ lọc hoặc đổi từ khóa tìm kiếm."
              : "Ghi lại sự cố, bảo trì, kiểm tra PCCC, vệ sinh... kèm ảnh hiện trường để cả đội cùng theo dõi."}
            action={
              hasActiveFilters(filters)
                ? <ButtonLink href="/logbook" variant="secondary">Xóa bộ lọc</ButtonLink>
                : canWrite ? <ButtonLink href={newHref}><Plus className="size-4" aria-hidden /> Ghi nhật ký đầu tiên</ButtonLink> : undefined
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => {
            const label = dayLabel(g.day, today);
            return (
              <section key={g.day} aria-label={`${label.title} ${label.date}`}>
                <h2 className="sticky top-14 z-10 -mx-4 mb-2 flex items-baseline gap-2 bg-slate-50/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-8 lg:px-8">
                  <span className="font-semibold text-slate-900">{label.title}</span>
                  <span className="text-xs text-slate-500">{label.date}</span>
                  <span className="ml-auto text-xs text-slate-400">{g.items.length} mục</span>
                </h2>
                <div className="space-y-2">
                  {g.items.map((it) => <EntryCard key={it.id} item={it} now={now} showBuilding={!room} />)}
                </div>
              </section>
            );
          })}

          <div className="flex flex-col items-center gap-2 pb-4 pt-2">
            <p className="text-xs text-slate-500">Đang hiển thị {items.length} mục</p>
            {hasMore && filters.page < MAX_PAGES && (
              <ButtonLink href={logbookHref(filters, { page: filters.page + 1 })} scroll={false} variant="secondary" size="lg" className="w-full sm:w-auto">
                <ChevronDown className="size-5" aria-hidden /> Xem thêm {PAGE_SIZE} mục
              </ButtonLink>
            )}
            {hasMore && filters.page >= MAX_PAGES && (
              <p className="text-sm text-slate-500">Danh sách quá dài — hãy lọc theo tòa, loại hoặc từ khóa để xem tiếp.</p>
            )}
          </div>
        </div>
      )}

      {canWrite && (
        <Link
          href={newHref}
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-brand-600 pl-4 pr-5 font-semibold text-white shadow-lg shadow-brand-900/20 hover:bg-brand-700 sm:hidden"
          aria-label="Ghi nhật ký mới"
        >
          <Camera className="size-5" aria-hidden /> Ghi nhật ký
        </Link>
      )}
    </>
  );
}
