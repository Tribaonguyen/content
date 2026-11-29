"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { toneTile } from "@/components/ui/Badge";
import { ROOM_STATUS, ROOM_TYPES } from "@/core/labels";
import { formatVNDShort } from "@/core/format";
import type { RoomStatus } from "@/db/schema/core";
import { ROOM_STATUS_LIST, countStatuses, floorName, groupRoomsByFloor, normalizeText, roomTypeShort, shortDate } from "../logic";
import { toneDot } from "./tone";

export type RoomMapItem = {
  id: string;
  code: string;
  floor: number;
  roomType: string;
  listPrice: number;
  status: RoomStatus;
  availableFrom: string | null;
  tenantName: string | null;
};

type Filter = "all" | RoomStatus;

/** Sơ đồ phòng theo tầng: lọc trạng thái (chip kèm số lượng) + tìm mã phòng, chạm ô để mở hồ sơ phòng. */
export function RoomMap({ rooms, initialStatus = "all" }: { rooms: RoomMapItem[]; initialStatus?: Filter }) {
  const [filter, setFilter] = useState<Filter>(initialStatus);
  const [q, setQ] = useState("");
  const counts = useMemo(() => countStatuses(rooms), [rooms]);

  const floors = useMemo(() => {
    const term = normalizeText(q).replace(/\s+/g, "");
    const list = rooms.filter((r) =>
      (filter === "all" || r.status === filter) &&
      (!term || normalizeText(r.code).includes(term) || normalizeText(r.tenantName).replace(/\s+/g, "").includes(term)));
    return groupRoomsByFloor(list);
  }, [rooms, filter, q]);

  const chips: { key: Filter; label: string; n: number }[] = [
    { key: "all", label: "Tất cả", n: counts.total },
    ...ROOM_STATUS_LIST.map((s) => ({ key: s as Filter, label: ROOM_STATUS[s].label, n: counts[s] })),
  ];

  return (
    <div className="space-y-4">
      {/* Bộ lọc */}
      <div className="space-y-3">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Lọc theo trạng thái">
          {chips.map((c) => {
            const active = filter === c.key;
            return (
              <button
                key={c.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(c.key)}
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors",
                  active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                )}
              >
                {c.key !== "all" && <span className={cn("size-2.5 rounded-full", toneDot[ROOM_STATUS[c.key].tone])} />}
                {c.label}
                <span className={cn("tabular-nums", active ? "text-white/80" : "text-slate-400")}>{c.n}</span>
              </button>
            );
          })}
        </div>
        <div className="relative sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm mã phòng hoặc tên khách"
            aria-label="Tìm mã phòng"
            className="block h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-9 text-sm shadow-sm placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Xóa tìm kiếm" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700">
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      {/* Sơ đồ theo tầng */}
      {floors.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
          Không có phòng phù hợp bộ lọc.
        </p>
      ) : (
        <div className="space-y-4">
          {floors.map((f) => (
            <section key={f.floor} aria-label={floorName(f.floor)}>
              <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {floorName(f.floor)}
                <span className="font-normal normal-case text-slate-400">· {f.rooms.length} phòng</span>
              </h3>
              <div className="grid grid-cols-3 gap-2 min-[420px]:grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8">
                {f.rooms.map((r) => <RoomTileLink key={r.id} r={r} />)}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Chú thích màu */}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span className="font-medium text-slate-600">Chú thích:</span>
        {ROOM_STATUS_LIST.map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className={cn("size-3 rounded border", toneTile[ROOM_STATUS[s].tone])} />
            {ROOM_STATUS[s].label}
          </span>
        ))}
      </div>
    </div>
  );
}

function RoomTileLink({ r }: { r: RoomMapItem }) {
  const st = ROOM_STATUS[r.status];
  const title = [
    `Phòng ${r.code}`,
    st.label,
    ROOM_TYPES[r.roomType] ?? r.roomType,
    r.tenantName ? `Khách: ${r.tenantName}` : null,
    r.status === "notice" && r.availableFrom ? `Trống từ ${shortDate(r.availableFrom)}` : null,
  ].filter(Boolean).join(" · ");
  return (
    <Link
      href={`/rooms/${r.id}`}
      title={title}
      aria-label={title}
      className={cn(
        "flex min-h-[78px] flex-col justify-between gap-0.5 rounded-lg border p-2 transition hover:shadow-md active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
        toneTile[st.tone],
      )}
    >
      <div className="flex items-start justify-between gap-1">
        <span className="text-base font-bold leading-tight tabular-nums">{r.code}</span>
        <span className="mt-0.5 rounded bg-white/60 px-1 text-[10px] font-semibold leading-4">{roomTypeShort(r.roomType)}</span>
      </div>
      <span className="text-xs font-semibold tabular-nums">{formatVNDShort(r.listPrice)}</span>
      {r.tenantName && <span className="truncate text-[11px] opacity-80">{r.tenantName}</span>}
      {r.status === "notice" && r.availableFrom && (
        <span className="truncate text-[11px] font-semibold">Trống {shortDate(r.availableFrom)}</span>
      )}
      {!r.tenantName && !(r.status === "notice" && r.availableFrom) && (
        <span className="truncate text-[11px] opacity-70">{st.label}</span>
      )}
    </Link>
  );
}
