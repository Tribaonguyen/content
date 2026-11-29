/**
 * Mảnh giao diện Bảng hàng (không hook): thẻ chính sách, ảnh cuộn ngang, nút liên hệ, menu "⋯".
 */
import type { ReactNode } from "react";
import { Building2, Coins, FileText, Home, MoreHorizontal, Phone, ReceiptText, ShieldAlert, Sofa, Sparkles, Users, Wallet } from "lucide-react";
import type { SalesPolicy } from "@/db/schema/core";
import { cn } from "@/components/ui/cn";
import { buttonClass } from "@/components/ui/Button";
import { zaloLink } from "../logic";

type PolicyGroup = { key: string; icon: ReactNode; title: string; body: ReactNode };

const chipCls = "rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700";

/** Thẻ chính sách: chỉ hiện nhóm có dữ liệu. `internal` = hiện hoa hồng & ghi chú (chỉ trong app). */
export function PolicyCard({ policy, internal, fallbackNote, extra }: {
  policy: SalesPolicy | null | undefined; internal: boolean; fallbackNote?: string | null; extra?: PolicyGroup[];
}) {
  const p = policy ?? {};
  const groups: PolicyGroup[] = [];
  if (p.fees?.length) groups.push({
    key: "fees", icon: <ReceiptText className="size-4" />, title: "Phí dịch vụ",
    body: (
      <ul className="divide-y divide-slate-100 text-sm">
        {p.fees.map((f, i) => (
          <li key={i} className="flex justify-between gap-3 py-1.5"><span className="text-slate-600">{f.label}</span><b className="text-right font-semibold text-slate-900">{f.price}</b></li>
        ))}
      </ul>
    ),
  });
  if (p.amenities?.length) groups.push({ key: "amenities", icon: <Sparkles className="size-4" />, title: "Tiện ích tòa nhà", body: <Chips items={p.amenities} /> });
  if (p.furniture?.length) groups.push({ key: "furniture", icon: <Sofa className="size-4" />, title: "Nội thất có sẵn", body: <Chips items={p.furniture} /> });
  if (p.deposit) groups.push({ key: "deposit", icon: <Wallet className="size-4" />, title: "Đặt cọc", body: <p className="text-sm text-slate-800">{p.deposit}</p> });
  if (p.occupancy) groups.push({ key: "occupancy", icon: <Users className="size-4" />, title: "Số người & xe", body: <p className="text-sm text-slate-800">{p.occupancy}</p> });
  if (p.rules?.length) groups.push({ key: "rules", icon: <ShieldAlert className="size-4" />, title: "Quy định", body: <Chips items={p.rules} tone="red" /> });
  if (internal && p.commissionTiers?.length) groups.push({
    key: "commission", icon: <Coins className="size-4" />, title: "Hoa hồng theo kỳ hạn HĐ",
    body: (
      <div className="flex flex-wrap gap-2">
        {p.commissionTiers.map((t, i) => (
          <span key={i} className="rounded-xl bg-amber-50 px-3 py-1.5 text-sm ring-1 ring-amber-200">
            <span className="text-amber-800">{t.term}</span> <b className="text-amber-900">{t.pct}%</b>
          </span>
        ))}
      </div>
    ),
  });
  const note = internal ? p.note || fallbackNote : null;
  if (note) groups.push({ key: "note", icon: <FileText className="size-4" />, title: "Ghi chú", body: <p className="whitespace-pre-line text-sm text-slate-800">{note}</p> });
  if (extra) groups.push(...extra);
  if (!groups.length) return null;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {groups.map((g) => (
        <section key={g.key} className={cn("rounded-2xl bg-white p-3.5 ring-1 ring-slate-200", g.key === "fees" && "sm:row-span-2", g.key === "commission" && "bg-amber-50/40")}>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{g.icon}{g.title}</h3>
          {g.body}
        </section>
      ))}
    </div>
  );
}

function Chips({ items, tone }: { items: string[]; tone?: "red" }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((x, i) => <span key={i} className={cn(chipCls, tone === "red" && "bg-red-50 text-red-700")}>{x}</span>)}
    </div>
  );
}

/** Ảnh cuộn ngang; chưa có ảnh → khối placeholder có icon. */
export function PhotoStrip({ photos, alt }: { photos: { id: string; url: string; thumbUrl?: string; caption?: string | null }[]; alt: string }) {
  if (!photos.length) {
    return (
      <div className="grid h-36 place-items-center rounded-2xl bg-gradient-to-br from-brand-50 to-slate-100 ring-1 ring-slate-200">
        <span className="flex flex-col items-center gap-1 text-xs text-slate-400"><Building2 className="size-10 text-brand-300" />Chưa có ảnh</span>
      </div>
    );
  }
  return (
    <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      {photos.map((p) => (
        <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="h-44 w-72 shrink-0 snap-start overflow-hidden rounded-2xl bg-slate-100">
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh phục vụ qua route có kiểm tra quyền / link công khai */}
          <img src={p.thumbUrl || p.url} alt={p.caption ?? alt} loading="lazy" className="size-full object-cover" />
        </a>
      ))}
    </div>
  );
}

/** Ảnh bìa thẻ (hoặc placeholder). */
export function CoverImage({ src, alt, external }: { src: string | null; alt: string; external?: boolean }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- ảnh phục vụ qua route có kiểm tra quyền
    return <img src={src} alt={alt} loading="lazy" className="size-full object-cover" />;
  }
  return (
    <div className={cn("grid size-full place-items-center", external ? "bg-gradient-to-br from-violet-50 to-slate-100" : "bg-gradient-to-br from-brand-50 to-emerald-50")}>
      {external ? <Home className="size-9 text-violet-300" /> : <Building2 className="size-9 text-brand-300" />}
    </div>
  );
}

/** Nút Gọi + Zalo (link https://zalo.me/<sđt>). */
export function CallZalo({ phone, size = "md" }: { phone: string | null; size?: "sm" | "md" }) {
  if (!phone) return null;
  const z = zaloLink(phone);
  return (
    <div className="flex gap-2">
      <a href={`tel:${phone}`} className={buttonClass("secondary", size)}><Phone className="size-4" /> Gọi</a>
      {z && <a href={z} target="_blank" rel="noreferrer" className={buttonClass("secondary", size, "border-blue-300 text-blue-700")}>Zalo</a>}
    </div>
  );
}

/** Menu "⋯" (không cần JS — details/summary). */
export function MoreMenu({ children, label = "Thêm thao tác", align = "right" }: { children: ReactNode; label?: string; align?: "left" | "right" }) {
  return (
    <details className="group relative">
      <summary aria-label={label} className={cn(buttonClass("secondary", "md", "list-none px-3 [&::-webkit-details-marker]:hidden"))}>
        <MoreHorizontal className="size-5" />
      </summary>
      <div className={cn("absolute z-30 mt-1 min-w-52 overflow-hidden rounded-xl bg-white py-1 text-sm shadow-lg ring-1 ring-slate-200", align === "right" ? "right-0" : "left-0")}>
        {children}
      </div>
    </details>
  );
}

export const menuItemCls = "flex w-full items-center gap-2 px-3 py-2.5 text-left text-slate-700 hover:bg-slate-50";
