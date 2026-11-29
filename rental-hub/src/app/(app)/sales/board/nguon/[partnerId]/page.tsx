import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Coins, ExternalLink, FileText, Lock, ReceiptText, Search } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { formatDate, formatNumber, formatVNDShort, todayISO } from "@/core/format";
import { ROOM_TYPES } from "@/core/labels";
import { cn } from "@/components/ui/cn";
import { getExternalBoard } from "@/modules/sales/board";
import { describeFeatures, formatTime, one, phoneIn, type SearchParamsLike } from "@/modules/sales/logic";
import { ZaloCopyButton } from "@/modules/sales/components/ZaloCopy";
import { CallZalo, MoreMenu, PhotoStrip, PolicyCard, menuItemCls } from "@/modules/sales/components/board-bits";

export const metadata = { title: "Bảng hàng · nguồn ngoài" };

/** Bảng hàng của 1 địa chỉ nguồn ngoài (gom tin cùng đối tác + địa chỉ). Không có sơ đồ tầng. */
export default async function ExternalBoardPage(props: { params: Promise<{ partnerId: string }>; searchParams: Promise<SearchParamsLike> }) {
  const user = await requirePermission("sales.view");
  const { partnerId } = await props.params;
  const sp = await props.searchParams;
  const g = await getExternalBoard(user, partnerId, one(sp.a) ?? "");
  if (!g) notFound();
  const today = todayISO();
  const canLead = can(user, "lead.manage");
  const open = g.items.filter((i) => !i.hold);
  const phone = phoneIn(g.contact);
  const zaloInput = {
    title: g.title, area: g.area, addressFull: g.address,
    rooms: open.map((i) => ({ code: i.code, roomType: i.roomType, price: i.price, availableFrom: i.availableFrom, areaM2: i.areaM2 })),
    serviceFeeNote: g.serviceFeeNote, commissionText: g.commissionText, extraNote: g.policyNote, contact: g.contact, today,
  };

  return (
    <>
      <Link href="/sales/board" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ChevronLeft className="size-4" /> Phòng trống</Link>
      <PhotoStrip photos={[]} alt={g.title} />
      <header className="mt-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xl font-bold leading-tight text-slate-900 sm:text-2xl">{g.title}</h1>
            <p className="text-sm text-slate-500">{g.area} · <span className="text-violet-700">Nguồn ngoài · {g.partnerName}</span></p>
          </div>
        </div>
        {g.address && <p className="text-sm text-slate-700">📍 {g.address}</p>}
        {g.contact && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200">
            <p className="text-sm"><span className="text-slate-500">Dẫn xem</span> <b className="text-slate-900">{g.contact}</b></p>
            <CallZalo phone={phone} size="sm" />
          </div>
        )}
      </header>

      <div className="sticky top-14 z-20 -mx-4 mt-3 flex gap-2 bg-slate-50/95 px-4 py-2 backdrop-blur lg:top-0">
        <ZaloCopyButton input={zaloInput} shareRefs={open.slice(0, 10).map((i) => i.key)} canShare={canLead} className="flex-1" />
        <MoreMenu>
          <Link href={`/sales/inventory?source=external&q=${encodeURIComponent(g.title)}`} className={menuItemCls}><Search className="size-4" /> Tìm nâng cao</Link>
          {g.photosUrl && <a href={g.photosUrl} target="_blank" rel="noreferrer" className={menuItemCls}><ExternalLink className="size-4" /> Album ảnh</a>}
        </MoreMenu>
      </div>

      <section className="mt-3">
        <h2 className="mb-2 text-base font-semibold text-slate-900">Danh sách phòng ({open.length} trống)</h2>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {g.items.map((i) => {
            const soon = i.availableFrom && i.availableFrom > today;
            return (
              <li key={i.key}>
                <Link href={`/sales/inventory/listing/${i.id}`}
                  className={cn("flex items-center gap-3 rounded-xl p-3 ring-1 transition active:scale-[0.99]",
                    i.hold ? "bg-amber-100 ring-amber-300" : soon ? "border-2 border-dashed border-emerald-400 bg-emerald-50 ring-transparent" : "bg-white ring-slate-200 hover:ring-brand-400")}>
                  <span className={cn("grid size-12 shrink-0 place-items-center rounded-lg text-sm font-bold", i.hold ? "bg-amber-300 text-amber-950" : soon ? "bg-emerald-100 text-emerald-800" : "bg-emerald-500 text-white")}>{i.code ?? "—"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <b className="text-base tabular-nums text-slate-900">{formatVNDShort(i.price)}</b>
                      <span className="text-xs text-slate-500">{ROOM_TYPES[i.roomType] ?? i.roomType}{i.areaM2 != null ? ` · ${formatNumber(i.areaM2)}m²` : ""}</span>
                    </span>
                    <span className="block truncate text-xs text-slate-600">
                      {i.hold ? <><Lock className="mr-0.5 inline size-3" />{i.hold.salesName} lock đến {formatTime(i.hold.expiresAt)}</> : soon ? `Trống từ ${formatDate(i.availableFrom)}` : "Trống ngay"}
                      {describeFeatures(i.features).length ? ` · ${describeFeatures(i.features).slice(0, 2).join(", ")}` : ""}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-5">
        <h2 className="mb-2 text-base font-semibold text-slate-900">Chính sách</h2>
        <PolicyCard policy={null} internal extra={[
          ...(g.serviceFeeNote ? [{ key: "fees", icon: <ReceiptText className="size-4" />, title: "Phí dịch vụ", body: <p className="text-sm text-slate-800">{g.serviceFeeNote}</p> }] : []),
          ...(g.commissionText ? [{ key: "commission", icon: <Coins className="size-4" />, title: "Hoa hồng", body: <p className="text-sm font-semibold text-amber-900">{g.commissionText}</p> }] : []),
          ...(g.policyNote ? [{ key: "note", icon: <FileText className="size-4" />, title: "Chính sách đối tác", body: <p className="whitespace-pre-line text-sm text-slate-800">{g.policyNote}</p> }] : []),
        ]} />
      </section>
    </>
  );
}
