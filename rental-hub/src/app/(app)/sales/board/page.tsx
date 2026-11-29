import Link from "next/link";
import { CalendarClock, Search, SlidersHorizontal } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { cn } from "@/components/ui/cn";
import { listBoard } from "@/modules/sales/board";
import { BOARD_ROOM_TYPES, PRICE_BANDS, buildQuery, cardSummary, one, type SearchParamsLike } from "@/modules/sales/logic";
import { CoverImage } from "@/modules/sales/components/board-bits";

export const metadata = { title: "Bảng hàng" };

/** BẢNG HÀNG — trang chủ của sale: tòa nào đang trống phòng, giá từ bao nhiêu, hoa hồng. */
export default async function SalesBoardPage(props: { searchParams: Promise<SearchParamsLike> }) {
  const user = await requirePermission("sales.view");
  const sp = await props.searchParams;
  const f = { q: one(sp.q), district: one(sp.d), price: one(sp.p), type: one(sp.t) };
  const { cards, districts, total } = await listBoard(user, f);
  const href = (patch: Partial<typeof f>) => {
    const v = { ...f, ...patch };
    return `/sales/board${buildQuery({ q: v.q, d: v.district, p: v.price, t: v.type })}`;
  };
  const chip = (active: boolean) => cn(
    "shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
    active ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-brand-400",
  );
  const filtered = !!(f.q || f.district || f.price || f.type);

  return (
    <>
      <div className="mb-3 flex items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Phòng trống</h1>
          <p className="text-sm text-slate-500"><b className="text-emerald-700">{total}</b> phòng · {cards.length} nơi</p>
        </div>
        <Link href="/sales/inventory" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          <SlidersHorizontal className="size-4" /> Tìm nâng cao
        </Link>
      </div>

      <form method="get" className="relative mb-2">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <input name="q" defaultValue={f.q ?? ""} placeholder="Tên đường, quận, tòa… (không dấu cũng được)" aria-label="Tìm"
          className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30" />
        {f.district && <input type="hidden" name="d" value={f.district} />}
        {f.price && <input type="hidden" name="p" value={f.price} />}
        {f.type && <input type="hidden" name="t" value={f.type} />}
      </form>

      <div className="-mx-4 mb-1.5 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {districts.map((d) => (
          <Link key={d} href={href({ district: f.district === d ? undefined : d })} className={chip(f.district === d)}>{d}</Link>
        ))}
      </div>
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {PRICE_BANDS.map((b) => <Link key={b.id} href={href({ price: f.price === b.id ? undefined : b.id })} className={chip(f.price === b.id)}>{b.label}</Link>)}
        <span className="mx-1 w-px shrink-0 bg-slate-200" />
        {BOARD_ROOM_TYPES.map((t) => <Link key={t.id} href={href({ type: f.type === t.id ? undefined : t.id })} className={chip(f.type === t.id)}>{t.label}</Link>)}
        {filtered && <Link href="/sales/board" className="shrink-0 px-2 py-1.5 text-sm text-slate-500 underline">Xóa lọc</Link>}
      </div>

      {cards.length === 0 ? (
        <div className="rounded-2xl bg-white p-8 text-center ring-1 ring-slate-200">
          <p className="font-semibold text-slate-800">Không có phòng trống phù hợp</p>
          <p className="mt-1 text-sm text-slate-500">Thử bỏ bớt bộ lọc{filtered ? <> hoặc <Link href="/sales/board" className="text-brand-700 underline">xem tất cả</Link></> : ""}.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => (
            <li key={c.key}>
              <Link href={c.href} className="group flex gap-3 overflow-hidden rounded-2xl bg-white p-2.5 shadow-sm ring-1 ring-slate-200 transition hover:ring-brand-400 active:scale-[0.99]">
                <div className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                  <CoverImage src={c.cover} alt={c.title} external={c.kind === "external"} />
                  {c.count > 0 && (
                    <span className="absolute inset-x-0 bottom-0 bg-emerald-600/95 py-0.5 text-center text-xs font-bold text-white">{c.count} trống</span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-base font-semibold leading-snug text-slate-900 group-hover:text-brand-700">{c.title}</p>
                  <p className="truncate text-xs text-slate-500">
                    {c.area}{c.kind === "external" ? <span className="text-violet-700"> · {c.sourceLabel}</span> : null}
                  </p>
                  <p className="text-sm font-medium text-slate-800">{cardSummary(c)}</p>
                  <div className="flex flex-wrap gap-1">
                    {c.commission && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">{c.commission}</span>}
                    {c.soonCount > 0 && <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-emerald-400 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700"><CalendarClock className="size-3" />Có phòng sắp trống</span>}
                    {c.heldCount > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">{c.heldCount} đang lock</span>}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
