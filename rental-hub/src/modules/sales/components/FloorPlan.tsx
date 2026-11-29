"use client";
/**
 * SƠ ĐỒ PHÒNG THEO TẦNG (giống bảng tính nhóm Zalo): tầng cao ở trên, mỗi tầng 1 hàng ô màu theo trạng thái.
 * Bấm ô → bottom sheet chi tiết phòng + 3 nút: Gửi khách · Lock · Đặt lịch xem.
 */
import { useState } from "react";
import { CalendarPlus, ImageIcon, Lock, Sun, Unlock, Wind, X, Fence } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { FormMessage } from "@/components/ui/FormMessage";
import { formatDate, formatNumber, formatVND, formatVNDShort } from "@/core/format";
import { ROOM_TYPES } from "@/core/labels";
import { CELL_STATES, cellBadges, countStates, groupByFloor, isSellableState, type CellState, type FloorCell } from "../board-logic";
import { describeFeatures, formatTime } from "../logic";
import { quickLockAction, releaseHoldAction } from "../actions";
import { QuickShareButton } from "./InventoryPicker";
import { ViewingForm } from "./ItemActions";
import { PendingButton, useActionForm } from "./form-kit";

type PhotoLite = { id: string; url: string; thumbUrl: string; caption: string | null };

export const CELL_CLASS: Record<CellState, string> = {
  vacant: "bg-emerald-500 text-white ring-1 ring-emerald-600 shadow-sm",
  soon: "bg-emerald-50 text-emerald-900 border-2 border-dashed border-emerald-400",
  held: "bg-amber-300 text-amber-950 ring-1 ring-amber-400",
  occupied: "bg-slate-100 text-slate-400 ring-1 ring-slate-200",
  maintenance: "text-slate-500 ring-1 ring-slate-300 bg-[repeating-linear-gradient(135deg,#f1f5f9_0_6px,#e2e8f0_6px_12px)]",
};

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function Legend({ counts }: { counts?: Record<CellState, number> }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-slate-600">
      {(Object.keys(CELL_STATES) as CellState[]).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className={cn("inline-block size-3.5 rounded", CELL_CLASS[s])} />
          {CELL_STATES[s].short}{counts ? <b className="tabular-nums text-slate-800">{counts[s]}</b> : null}
        </span>
      ))}
    </div>
  );
}

function CellIcons({ features, light }: { features: FloorCell["features"]; light: boolean }) {
  const b = cellBadges(features);
  if (!b.length) return null;
  const cls = cn("size-3", light ? "text-white/90" : "text-current opacity-70");
  return (
    <span className="flex gap-0.5">
      {b.includes("balcony") && <Fence className={cls} aria-label="Ban công" />}
      {b.includes("skylight") && <Wind className={cls} aria-label="Giếng trời" />}
      {b.includes("window") && <Sun className={cls} aria-label="Cửa sổ trời" />}
    </span>
  );
}

export function FloorPlan({
  cells, roomPhotos, userId, viewAll, canLead, leads, defaultAt, buildingName,
}: {
  cells: FloorCell[];
  roomPhotos: Record<string, PhotoLite[]>;
  userId: string;
  viewAll: boolean;
  canLead: boolean;
  leads: { id: string; label: string }[];
  defaultAt: string;
  buildingName: string;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const floors = groupByFloor(cells);
  const counts = countStates(cells);
  const open = cells.find((c) => c.id === openId) ?? null;

  return (
    <>
      <div className="mb-3"><Legend counts={counts} /></div>
      {floors.length === 0 ? (
        <p className="rounded-xl bg-white p-4 text-sm text-slate-500 ring-1 ring-slate-200">Tòa chưa có phòng.</p>
      ) : (
        <div className="space-y-1.5 rounded-2xl bg-white p-2 ring-1 ring-slate-200 sm:p-3">
          {floors.map((f) => (
            <div key={f.floor} className="flex items-stretch gap-1.5">
              <div className="grid w-8 shrink-0 place-items-center rounded-lg bg-slate-800 text-center text-[11px] font-semibold leading-tight text-white">
                {f.label.replace("Tầng ", "T")}
              </div>
              <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5">
                {f.cells.map((c) => {
                  const light = c.state === "vacant";
                  return (
                    <button
                      key={c.id} type="button" onClick={() => setOpenId(c.id)}
                      aria-label={`Phòng ${c.code} · ${CELL_STATES[c.state].label}`}
                      className={cn("flex min-h-14 min-w-[3.4rem] flex-1 shrink-0 flex-col items-start justify-between rounded-lg px-1.5 py-1.5 text-left transition active:scale-95", CELL_CLASS[c.state])}
                    >
                      <span className="flex w-full items-center justify-between gap-1">
                        <b className="text-[13px] leading-none">{c.code}</b>
                        {c.hold ? <Lock className="size-3" /> : c.state === "occupied" ? null : <CellIcons features={c.features} light={light} />}
                      </span>
                      <span className="text-xs font-semibold tabular-nums leading-none">
                        {c.state === "soon" && c.availableFrom ? ddmm(c.availableFrom) : formatVNDShort(c.price)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {open && (
        <RoomSheet
          key={open.id} cell={open} photos={roomPhotos[open.id] ?? []} userId={userId} viewAll={viewAll}
          canLead={canLead} leads={leads} defaultAt={defaultAt} buildingName={buildingName} onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}

function LockButton({ itemRef }: { itemRef: string }) {
  const { state, pending, onSubmit } = useActionForm(quickLockAction.bind(null, itemRef));
  return (
    <form onSubmit={onSubmit} className="contents">
      <PendingButton pending={pending} variant="secondary" pendingText="..." className="w-full border-amber-300 text-amber-800">
        <Lock className="size-4" /> Lock 2h
      </PendingButton>
      {state && !state.ok && <div className="col-span-full"><FormMessage state={state} /></div>}
    </form>
  );
}

function ReleaseButton({ holdId }: { holdId: string }) {
  const { state, pending, onSubmit } = useActionForm(releaseHoldAction.bind(null, holdId));
  return (
    <form onSubmit={onSubmit} className="contents">
      <PendingButton pending={pending} variant="secondary" pendingText="..." className="w-full"><Unlock className="size-4" /> Mở lock</PendingButton>
      {state && !state.ok && <div className="col-span-full"><FormMessage state={state} /></div>}
    </form>
  );
}

function RoomSheet({
  cell, photos, userId, viewAll, canLead, leads, defaultAt, buildingName, onClose,
}: {
  cell: FloorCell; photos: PhotoLite[]; userId: string; viewAll: boolean; canLead: boolean;
  leads: { id: string; label: string }[]; defaultAt: string; buildingName: string; onClose: () => void;
}) {
  const [showViewing, setShowViewing] = useState(false);
  const ref = `room:${cell.id}`;
  const sellable = isSellableState(cell.state);
  const features = describeFeatures(cell.features);
  const myHold = cell.hold && (cell.hold.salesId === userId || viewAll);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={`Phòng ${cell.code}`}>
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-100 bg-white/95 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-2">
            <span className={cn("rounded-md px-2 py-0.5 text-sm font-bold", CELL_CLASS[cell.state])}>P.{cell.code}</span>
            <span className="text-sm text-slate-600">{CELL_STATES[cell.state].label}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X className="size-5" /></button>
        </div>

        {photos.length > 0 ? (
          <div className="flex snap-x gap-2 overflow-x-auto px-4 pt-3">
            {photos.map((p) => (
              <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="h-40 w-60 shrink-0 snap-start overflow-hidden rounded-xl bg-slate-100">
                {/* eslint-disable-next-line @next/next/no-img-element -- ảnh phục vụ qua route có kiểm tra quyền */}
                <img src={p.thumbUrl || p.url} alt={p.caption ?? `Ảnh phòng ${cell.code}`} loading="lazy" className="size-full object-cover" />
              </a>
            ))}
          </div>
        ) : (
          <div className="mx-4 mt-3 grid h-24 place-items-center rounded-xl bg-slate-50 text-slate-300 ring-1 ring-slate-100">
            <span className="flex items-center gap-2 text-xs text-slate-400"><ImageIcon className="size-6" /> Chưa có ảnh phòng</span>
          </div>
        )}

        <div className="space-y-3 p-4">
          <div className="flex items-end justify-between gap-2">
            <p className="text-2xl font-bold tabular-nums text-slate-900">{formatVND(cell.price)}<span className="text-sm font-normal text-slate-500">/tháng</span></p>
            <p className="text-right text-sm text-slate-600">
              {ROOM_TYPES[cell.roomType] ?? cell.roomType}{cell.areaM2 != null ? ` · ${formatNumber(cell.areaM2)} m²` : ""}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg bg-slate-50 px-3 py-2"><p className="text-xs text-slate-500">Cọc</p><p className="font-semibold tabular-nums">{cell.depositAmount ? formatVND(cell.depositAmount) : "Theo chính sách"}</p></div>
            <div className="rounded-lg bg-slate-50 px-3 py-2"><p className="text-xs text-slate-500">Ngày trống</p><p className="font-semibold">{cell.state === "soon" && cell.availableFrom ? formatDate(cell.availableFrom) : sellable ? "Trống ngay" : "—"}</p></div>
          </div>
          {features.length > 0 && (
            <div className="flex flex-wrap gap-1.5">{features.map((f) => <span key={f} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">{f}</span>)}</div>
          )}
          {cell.hold && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
              <Lock className="mr-1 inline size-3.5" />{cell.hold.salesId === userId ? "Bạn" : cell.hold.salesName} đang lock đến <b>{formatTime(new Date(cell.hold.expiresAt))}</b>
            </p>
          )}

          {canLead && (sellable || myHold) && (
            <div className="grid grid-cols-3 gap-2 pt-1">
              {sellable && !cell.hold
                ? <QuickShareButton refs={[ref]} leads={leads} defaultTitle={`Phòng ${cell.code} · ${buildingName}`} className="w-full px-2" />
                : <span />}
              {cell.hold ? (myHold ? <ReleaseButton holdId={cell.hold.id} /> : <span />) : sellable ? <LockButton itemRef={ref} /> : <span />}
              {sellable && (
                <button type="button" onClick={() => setShowViewing((v) => !v)}
                  className={cn("inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 text-sm font-medium text-slate-700 shadow-sm", showViewing && "border-brand-500 text-brand-700")}>
                  <CalendarPlus className="size-4" /> Lịch xem
                </button>
              )}
            </div>
          )}
          {showViewing && sellable && (
            <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
              {leads.length
                ? <ViewingForm itemRef={ref} leads={leads} defaultAt={defaultAt} />
                : <p className="text-sm text-slate-500">Chưa có khách đang chăm sóc — thêm khách ở tab “Khách” trước.</p>}
            </div>
          )}
          {!sellable && !cell.hold && <p className="text-center text-xs text-slate-400">Phòng không trong kho bán.</p>}
        </div>
      </div>
    </div>
  );
}
