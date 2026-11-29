import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, FolderOpen, Megaphone, Pencil, Search } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { todayISO } from "@/core/format";
import { getBuildingBoard, canEditPolicy } from "@/modules/sales/board";
import { leadOptions } from "@/modules/sales/queries";
import { buildUpdateNotice, defaultViewingInput, isPolicyEmpty, isSellableState, one, type SearchParamsLike } from "@/modules/sales/logic";
import { FloorPlan } from "@/modules/sales/components/FloorPlan";
import { ZaloCopyButton } from "@/modules/sales/components/ZaloCopy";
import { CopyButton } from "@/modules/sales/components/ShareResult";
import { CallZalo, MoreMenu, PhotoStrip, PolicyCard, menuItemCls } from "@/modules/sales/components/board-bits";

export const metadata = { title: "Bảng hàng" };

/** BẢNG HÀNG 1 TÒA: ảnh, sơ đồ phòng theo tầng, chính sách, copy tin Zalo. */
export default async function BuildingBoardPage(props: { params: Promise<{ buildingId: string }>; searchParams: Promise<SearchParamsLike> }) {
  const user = await requirePermission("sales.view");
  const { buildingId } = await props.params;
  const board = await getBuildingBoard(user, buildingId); // ngoài phạm vi / không phân phối → null
  if (!board) notFound();
  const sp = await props.searchParams;
  const today = todayISO();
  const canLead = can(user, "lead.manage");
  const leads = canLead ? await leadOptions(user) : [];
  const b = board.building;

  const sellable = board.cells.filter((c) => isSellableState(c.state) && !c.hold);
  const notice = buildUpdateNotice({ title: b.name, events: board.events, vacantCodes: sellable.map((c) => c.code) });
  const zaloInput = {
    title: b.name, area: b.area, addressFull: b.address,
    rooms: sellable.map((c) => ({ code: c.code, roomType: c.roomType, price: c.price, availableFrom: c.availableFrom, areaM2: c.areaM2 })),
    policy: board.policy,
    extraNote: isPolicyEmpty(board.policy) ? b.salesNote : null,
    commissionText: board.commission,
    contact: b.managerName ? `${b.managerName}${b.managerPhone ? ` ${b.managerPhone}` : ""}` : null,
    today,
  };

  return (
    <>
      <Link href="/sales/board" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ChevronLeft className="size-4" /> Phòng trống</Link>
      {one(sp.saved) && <p className="mb-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">Đã lưu chính sách sale.</p>}

      <PhotoStrip photos={board.photos} alt={b.name} />

      <header className="mt-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xl font-bold leading-tight text-slate-900 sm:text-2xl">{b.name}</h1>
            <p className="text-sm text-slate-500">{b.area}</p>
          </div>
          {board.commission && <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-sm font-semibold text-amber-800 ring-1 ring-amber-200">{board.commission}</span>}
        </div>
        <p className="text-sm text-slate-700">📍 {b.address}</p>
        {b.managerName && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200">
            <p className="text-sm"><span className="text-slate-500">Quản lý</span> <b className="text-slate-900">{b.managerName}</b></p>
            <CallZalo phone={b.managerPhone} size="sm" />
          </div>
        )}
      </header>

      <div className="sticky top-14 z-20 -mx-4 mt-3 flex gap-2 bg-slate-50/95 px-4 py-2 backdrop-blur lg:top-0">
        <ZaloCopyButton input={zaloInput} shareRefs={sellable.slice(0, 10).map((c) => `room:${c.id}`)} canShare={canLead} className="flex-1" />
        <CopyButton text={notice} label="Báo cập nhật" copiedLabel="Đã chép" className="px-3" />
        <MoreMenu>
          {canEditPolicy(user) && <Link href={`/sales/board/${b.id}/policy`} className={menuItemCls}><Pencil className="size-4" /> Sửa chính sách</Link>}
          <Link href={`/sales/inventory${b.area ? `?q=${encodeURIComponent(b.name)}` : ""}`} className={menuItemCls}><Search className="size-4" /> Tìm nâng cao</Link>
          {b.photoFolderUrl && <a href={b.photoFolderUrl} target="_blank" rel="noreferrer" className={menuItemCls}><FolderOpen className="size-4" /> Thư mục ảnh (Drive)</a>}
          <div className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500"><Megaphone className="mr-1 inline size-3.5" />{notice.split("\n")[0]}</div>
        </MoreMenu>
      </div>

      <section className="mt-3">
        <h2 className="mb-2 text-base font-semibold text-slate-900">Sơ đồ phòng</h2>
        <FloorPlan
          cells={board.cells} roomPhotos={board.roomPhotos} userId={user.id} viewAll={can(user, "lead.view_all")}
          canLead={canLead} leads={leads} defaultAt={defaultViewingInput(new Date())} buildingName={b.name}
        />
      </section>

      <section className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Chính sách</h2>
          {canEditPolicy(user) && <Link href={`/sales/board/${b.id}/policy`} className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"><Pencil className="size-3.5" /> Sửa</Link>}
        </div>
        {isPolicyEmpty(board.policy) && !b.salesNote ? (
          <p className="rounded-2xl bg-white p-4 text-sm text-slate-500 ring-1 ring-slate-200">Chưa có chính sách sale cho tòa này.</p>
        ) : (
          <PolicyCard policy={board.policy} internal fallbackNote={b.salesNote} />
        )}
      </section>
    </>
  );
}
