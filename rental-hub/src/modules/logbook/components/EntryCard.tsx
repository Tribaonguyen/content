import Link from "next/link";
import { Bot, Building2, Camera, Coins, DoorOpen, Hourglass, UserRound } from "lucide-react";
import { Badge, LabelBadge } from "@/components/ui/Badge";
import { cn } from "@/components/ui/cn";
import { LOG_CATEGORY, LOG_SEVERITY, LOG_STATUS } from "@/core/labels";
import { formatDateTime, formatVND } from "@/core/format";
import type { LogListItem } from "../queries";
import { excerpt, formatAge, incidentAgeDays } from "../logic";
import { CategoryIcon, accentClass } from "./shared";

const isOpen = (s: LogListItem["status"]) => s === "open" || s === "in_progress";

/** Thẻ 1 mục trên dòng thời gian. Cả thẻ bấm được (link tiêu đề phủ thẻ), link tòa/phòng nằm trên. */
export function EntryCard({ item, now, showBuilding = true }: { item: LogListItem; now: Date; showBuilding?: boolean }) {
  const text = excerpt(item.content, 180);
  return (
    <article
      className={cn(
        "relative rounded-xl border border-l-4 border-slate-200 bg-white p-3 shadow-sm transition-colors hover:border-slate-300 sm:p-4",
        accentClass(item.severity, item.status),
        item.isSystem && "bg-slate-50/60",
      )}
    >
      <div className="flex gap-3">
        <CategoryIcon category={item.category} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <LabelBadge map={LOG_CATEGORY} value={item.category} />
            {!item.isSystem && <LabelBadge map={LOG_SEVERITY} value={item.severity} />}
            <LabelBadge map={LOG_STATUS} value={item.status} />
            {item.isSystem && <Badge tone="gray"><Bot className="size-3" aria-hidden /> Tự động</Badge>}
          </div>
          <h3 className="mt-1.5 text-[15px] font-semibold leading-snug text-slate-900">
            <Link href={`/logbook/${item.id}`} className="after:absolute after:inset-0 after:rounded-xl hover:text-brand-700 focus-visible:outline-none">
              {item.title}
            </Link>
          </h3>
          {text && <p className="mt-0.5 line-clamp-2 text-sm text-slate-600">{text}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
            {showBuilding && (
              <Link href={`/buildings/${item.buildingId}`} className="relative z-10 inline-flex items-center gap-1 hover:text-brand-700 hover:underline">
                <Building2 className="size-3.5" aria-hidden /> {item.buildingName}
              </Link>
            )}
            {item.roomId && (
              <Link href={`/rooms/${item.roomId}`} className="relative z-10 inline-flex items-center gap-1 font-medium text-slate-700 hover:text-brand-700 hover:underline">
                <DoorOpen className="size-3.5" aria-hidden /> Phòng {item.roomCode}
              </Link>
            )}
            {!item.roomId && !showBuilding && <span className="inline-flex items-center gap-1"><Building2 className="size-3.5" aria-hidden /> Cấp tòa nhà</span>}
            <span className="inline-flex items-center gap-1"><UserRound className="size-3.5" aria-hidden /> {item.createdByName ?? "Hệ thống"}</span>
            <time dateTime={item.occurredAt.toISOString()} className="tabular-nums">{formatDateTime(item.occurredAt)}</time>
            {item.cost !== null && item.cost > 0 && (
              <span className="inline-flex items-center gap-1 font-medium text-slate-700"><Coins className="size-3.5" aria-hidden /> {formatVND(item.cost)}</span>
            )}
            {item.photoCount > 0 && (
              <span className="inline-flex items-center gap-1"><Camera className="size-3.5" aria-hidden /> {item.photoCount} ảnh</span>
            )}
            {isOpen(item.status) && (
              <span className="inline-flex items-center gap-1 font-medium text-red-600">
                <Hourglass className="size-3.5" aria-hidden /> Mở {formatAge(incidentAgeDays(item.occurredAt, now)).toLowerCase()}
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

/** Dòng gọn cho khối trên trang phòng / tòa / tổng quan. */
export function CompactEntry({ item, now, showBuilding = false }: { item: LogListItem; now: Date; showBuilding?: boolean }) {
  const open = isOpen(item.status);
  const where = [
    showBuilding ? item.buildingName : null,
    item.roomId ? `Phòng ${item.roomCode}` : showBuilding ? null : "Cấp tòa nhà",
  ].filter(Boolean).join(" · ");
  return (
    <li>
      <Link href={`/logbook/${item.id}`} className="flex items-start gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-slate-50">
        <CategoryIcon category={item.category} className="size-8" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900">{item.title}</p>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {formatDateTime(item.occurredAt)}
            {where && ` · ${where}`}
            {item.photoCount > 0 && ` · ${item.photoCount} ảnh`}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {item.status ? <LabelBadge map={LOG_STATUS} value={item.status} /> : <LabelBadge map={LOG_CATEGORY} value={item.category} />}
          {open && (
            <span className="text-[11px] font-medium text-red-600">{formatAge(incidentAgeDays(item.occurredAt, now))}</span>
          )}
        </div>
      </Link>
    </li>
  );
}
