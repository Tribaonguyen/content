"use client";
/** Đổi trạng thái / giá nhanh ngay trên danh sách tin. */
import { useActionState, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { LISTING_STATUS } from "@/core/labels";
import { formatVND, parseMoney } from "@/core/format";
import { cn } from "@/components/ui/cn";
import { setListingPriceAction, setListingStatusAction } from "../actions";

const tones: Record<string, string> = {
  green: "border-emerald-300 bg-emerald-50 text-emerald-800",
  orange: "border-orange-300 bg-orange-50 text-orange-800",
  gray: "border-slate-300 bg-slate-50 text-slate-700",
  red: "border-red-300 bg-red-50 text-red-800",
};

export function QuickStatus({ listingId, status }: { listingId: string; status: string }) {
  const [state, action, pending] = useActionState(setListingStatusAction, null);
  return (
    <form action={action} className="min-w-0" key={status}>
      <input type="hidden" name="listingId" value={listingId} />
      <label className="sr-only" htmlFor={`st-${listingId}`}>Trạng thái</label>
      <select
        id={`st-${listingId}`}
        name="status"
        defaultValue={status}
        disabled={pending}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className={cn("h-8 w-full max-w-36 rounded-md border px-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/30 disabled:opacity-60", tones[LISTING_STATUS[status]?.tone ?? "gray"] ?? tones.gray)}
      >
        {Object.entries(LISTING_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
      </select>
      {state && !state.ok && <p className="mt-1 text-[11px] text-red-600">{state.error}</p>}
    </form>
  );
}

export function QuickPrice({ listingId, price }: { listingId: string; price: number }) {
  const [state, action, pending] = useActionState(setListingPriceAction, null);
  const [text, setText] = useState(formatVND(price, false));
  const parsed = parseMoney(text);
  const changed = parsed !== null && parsed !== price;
  return (
    <form action={action} className="flex min-w-0 items-center gap-1">
      <input type="hidden" name="listingId" value={listingId} />
      <label className="sr-only" htmlFor={`pr-${listingId}`}>Giá thuê</label>
      <input
        id={`pr-${listingId}`}
        name="price"
        value={text}
        onChange={(e) => setText(e.target.value)}
        inputMode="decimal"
        autoComplete="off"
        className={cn("h-8 w-28 rounded-md border border-slate-300 px-2 text-right text-sm font-semibold tabular-nums focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20", text && parsed === null && "border-red-400")}
        title="Gõ 4tr1, 4.100.000 hoặc 500k"
      />
      {changed && (
        <button type="submit" disabled={pending} className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-60" aria-label="Lưu giá">
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
        </button>
      )}
      {state && !state.ok && <span className="text-[11px] text-red-600">{state.error}</span>}
    </form>
  );
}
