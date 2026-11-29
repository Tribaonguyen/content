"use client";
import Link from "next/link";
import { useState } from "react";
import { CalendarClock, Check, Coins, Send, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Form";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { cn } from "@/components/ui/cn";
import { formatVNDShort } from "@/core/format";
import { SHARE_MAX_ITEMS } from "../logic";
import { createShareAction, type ShareCreated } from "../actions";
import { FeatureTags, HoldBadge, ItemFacts, PriceTag, ReasonChips, ScorePill, SourceBadge, availabilityText } from "./bits";
import type { CardItem } from "./card-item";
import { PendingButton, useActionForm } from "./form-kit";
import { ShareResult } from "./ShareResult";

export function InventoryPicker({
  items, leads, defaultLeadId, canShare, today, defaultTitle, compact,
}: {
  items: CardItem[];
  leads: { id: string; label: string }[];
  defaultLeadId?: string;
  canShare: boolean;
  today: string;
  defaultTitle?: string;
  compact?: boolean;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const full = selected.length >= SHARE_MAX_ITEMS;
  const toggle = (ref: string) =>
    setSelected((s) => (s.includes(ref) ? s.filter((x) => x !== ref) : s.length >= SHARE_MAX_ITEMS ? s : [...s, ref]));

  return (
    <>
      <ul className={cn("grid grid-cols-1 gap-3", !compact && "md:grid-cols-2 xl:grid-cols-3")}>
        {items.map((it) => {
          const checked = selected.includes(it.ref);
          return (
            <li key={it.key}
              className={cn("relative flex flex-col gap-2 rounded-xl border bg-white p-3 shadow-sm transition-colors", checked ? "border-brand-500 ring-2 ring-brand-500/30" : "border-slate-200")}>
              <div className="flex items-start gap-3">
                {canShare && (
                  <button type="button" aria-label={checked ? "Bỏ chọn" : "Chọn để gửi khách"} aria-pressed={checked}
                    disabled={!checked && full}
                    onClick={() => toggle(it.ref)}
                    className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border-2 transition-colors disabled:opacity-40",
                      checked ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-transparent hover:border-brand-500")}>
                    <Check className="size-4" />
                  </button>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/sales/inventory/${it.kind}/${it.id}`} className="min-w-0 font-semibold leading-snug text-slate-900 hover:text-brand-700">
                      {it.title}
                    </Link>
                    {it.score !== undefined && <ScorePill score={it.score} />}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5"><SourceBadge kind={it.kind} label={it.sourceLabel} /></div>
                </div>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <PriceTag price={it.price} />
                {it.commissionEstimate != null && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700" title={it.commissionText ?? undefined}>
                    <Coins className="size-3.5" /> HH ~{formatVNDShort(it.commissionEstimate)}
                  </span>
                )}
              </div>
              <ItemFacts item={it} />
              <p className="inline-flex items-center gap-1 text-xs text-slate-600"><CalendarClock className="size-3.5 text-slate-400" />{availabilityText(it.availableFrom, today)}</p>
              {it.reasons ? <ReasonChips reasons={it.reasons} max={6} /> : <FeatureTags features={it.features} max={5} />}
              {it.hold && <div><HoldBadge salesName={it.hold.salesName} expiresAt={it.hold.expiresAt} mine={it.hold.mine} /></div>}
            </li>
          );
        })}
      </ul>

      {canShare && selected.length > 0 && !open && (
        <div className="fixed inset-x-0 bottom-16 z-30 px-3 lg:bottom-4 lg:left-64">
          <div className="mx-auto flex max-w-3xl items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
            <p className="flex-1 pl-2 text-sm font-medium text-slate-700">
              Đã chọn <b>{selected.length}</b>/{SHARE_MAX_ITEMS}
              {full && <span className="ml-1 text-xs text-amber-700">(tối đa)</span>}
            </p>
            <Button type="button" variant="ghost" size="sm" onClick={() => setSelected([])}>Bỏ chọn</Button>
            <Button type="button" onClick={() => setOpen(true)}><Send className="size-4" /> Gửi khách</Button>
          </div>
        </div>
      )}

      {open && (
        <SendSheet
          refs={selected} leads={leads} defaultLeadId={defaultLeadId} defaultTitle={defaultTitle}
          onClose={() => setOpen(false)}
          onSent={() => setSelected([])}
        />
      )}
    </>
  );
}

function SendSheet({ refs, leads, defaultLeadId, defaultTitle, onClose, onSent }: {
  refs: string[]; leads: { id: string; label: string }[]; defaultLeadId?: string; defaultTitle?: string; onClose: () => void; onSent: () => void;
}) {
  const [items] = useState(refs);
  const { state, pending, onSubmit } = useActionForm<ShareCreated>(createShareAction, { onSuccess: () => onSent() });
  const result = state?.ok ? state.data : undefined;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Gửi phòng cho khách">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">{result ? "Đã tạo link gửi khách" : `Gửi ${items.length} phòng cho khách`}</h2>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X className="size-5" /></button>
        </div>
        {result ? (
          <ShareResult info={result} />
        ) : (
          <form onSubmit={onSubmit} className="space-y-3">
            {items.map((r) => <input key={r} type="hidden" name="items" value={r} />)}
            <Field label="Khách nhận" htmlFor="share-lead" hint="Không chọn = link chung; khách đặt lịch sẽ tự tạo khách mới thuộc bạn.">
              <Select id="share-lead" name="leadId" defaultValue={defaultLeadId ?? ""}>
                <option value="">— Không gắn khách —</option>
                {leads.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </Select>
            </Field>
            <Field label="Tiêu đề" htmlFor="share-title" error={fieldError(state, "title")}>
              <Input id="share-title" name="title" defaultValue={defaultTitle ?? "Phòng phù hợp cho anh/chị"} maxLength={120} />
            </Field>
            <Field label="Lời nhắn" htmlFor="share-msg" error={fieldError(state, "message")}>
              <Textarea id="share-msg" name="message" rows={3} placeholder="Em gửi anh/chị mấy phòng hợp nhu cầu, anh/chị xem và đặt lịch giúp em nhé." />
            </Field>
            <FormMessage state={state} />
            <PendingButton pending={pending} pendingText="Đang tạo link..." className="w-full" size="lg"><Send className="size-4" /> Tạo link gửi khách</PendingButton>
            <p className="text-center text-xs text-slate-500">Link hết hạn sau 14 ngày · khách chỉ thấy khu vực gần đúng, không thấy địa chỉ chính xác & hoa hồng.</p>
          </form>
        )}
      </div>
    </div>
  );
}

/** Nút "Gửi khách" cho 1 hoặc vài phòng cố định (trang chi tiết phòng / trang khách). */
export function QuickShareButton({ refs, leads, defaultLeadId, defaultTitle, label = "Gửi khách", className }: {
  refs: string[]; leads: { id: string; label: string }[]; defaultLeadId?: string; defaultTitle?: string; label?: string; className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" className={className} onClick={() => setOpen(true)} disabled={!refs.length}><Send className="size-4" /> {label}</Button>
      {open && <SendSheet refs={refs} leads={leads} defaultLeadId={defaultLeadId} defaultTitle={defaultTitle} onClose={() => setOpen(false)} onSent={() => {}} />}
    </>
  );
}
