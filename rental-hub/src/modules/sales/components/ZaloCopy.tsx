"use client";
/**
 * "Copy tin Zalo": 2 bản — NHÓM SALE (đủ địa chỉ, hoa hồng) và KHÁCH (bỏ hoa hồng/địa chỉ chi tiết, kèm link xem ảnh).
 * Văn bản sinh bởi hàm thuần buildZaloText (board-logic.ts).
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import { Link2, MessageCircle, Send, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { FormMessage } from "@/components/ui/FormMessage";
import { buildZaloText, type ZaloInput } from "../board-logic";
import { createShareAction, type ShareCreated } from "../actions";
import { CopyButton, useOrigin } from "./ShareResult";
import { PendingButton, useActionForm } from "./form-kit";

export function ZaloCopyButton({ input, shareRefs, canShare, className }: {
  input: Omit<ZaloInput, "audience" | "shareUrl">;
  shareRefs: string[];
  canShare: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} className={className}><MessageCircle className="size-4" /> Copy tin Zalo</Button>
      {/* portal: nút nằm trong thanh sticky có backdrop-blur (tạo containing block cho position: fixed) */}
      {open && createPortal(<ZaloSheet input={input} shareRefs={shareRefs} canShare={canShare} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function ZaloSheet({ input, shareRefs, canShare, onClose }: {
  input: Omit<ZaloInput, "audience" | "shareUrl">; shareRefs: string[]; canShare: boolean; onClose: () => void;
}) {
  const [audience, setAudience] = useState<"team" | "customer">("team");
  const origin = useOrigin();
  const { state, pending, onSubmit } = useActionForm<ShareCreated>(createShareAction);
  const shareUrl = state?.ok && state.data ? `${origin}${state.data.path}` : null;
  const text = buildZaloText({ ...input, audience, shareUrl });
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Copy tin Zalo">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 text-sm font-medium">
            {(["team", "customer"] as const).map((a) => (
              <button key={a} type="button" onClick={() => setAudience(a)}
                className={cn("rounded-md px-3 py-1.5", audience === a ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>
                {a === "team" ? "Nhóm sale" : "Gửi khách"}
              </button>
            ))}
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X className="size-5" /></button>
        </div>
        <pre className="max-h-[45dvh] overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 font-sans text-sm leading-relaxed text-slate-800 ring-1 ring-slate-200">{text}</pre>
        {audience === "customer" && canShare && !shareUrl && shareRefs.length > 0 && (
          <form onSubmit={onSubmit} className="mt-3 space-y-2">
            {shareRefs.map((r) => <input key={r} type="hidden" name="items" value={r} />)}
            <input type="hidden" name="title" value={`Phòng trống · ${input.title}`.slice(0, 120)} />
            <PendingButton pending={pending} variant="secondary" pendingText="Đang tạo link..." className="w-full">
              <Link2 className="size-4" /> Thêm link xem ảnh & đặt lịch
            </PendingButton>
            <FormMessage state={state && !state.ok ? state : null} />
          </form>
        )}
        <CopyButton text={text} label="Sao chép tin" copiedLabel="Đã chép — dán vào Zalo" variant="primary" className="mt-3 h-12 w-full text-base" />
        <p className="mt-2 text-center text-xs text-slate-500">
          {audience === "team" ? "Bản nhóm sale có địa chỉ & hoa hồng — không gửi cho khách." : <><Send className="mr-1 inline size-3" />Bản khách: không có hoa hồng, chỉ khu vực.</>}
        </p>
      </div>
    </div>
  );
}
