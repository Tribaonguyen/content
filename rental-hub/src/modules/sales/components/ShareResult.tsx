"use client";
import { useState, useSyncExternalStore } from "react";
import { Check, Copy, ExternalLink, MessageCircle } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/Button";
import { shareMessage, zaloLink } from "../logic";

const noop = () => () => {};
/** Origin của trang hiện tại (SSR: chuỗi rỗng → hiển thị đường dẫn tương đối). */
export function useOrigin() {
  return useSyncExternalStore(noop, () => window.location.origin, () => "");
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  }
}

export function CopyButton({ text, label, copiedLabel = "Đã sao chép", variant = "secondary", size = "md", className }: {
  text: string; label: string; copiedLabel?: string; variant?: "primary" | "secondary" | "ghost"; size?: "sm" | "md"; className?: string;
}) {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <Button
      type="button" variant={variant} size={size} className={className}
      onClick={async () => {
        const ok = await copyText(text);
        setCopied(ok);
        setTimeout(() => setCopied(null), 2500);
      }}
    >
      {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
      {copied ? copiedLabel : copied === false ? "Không sao chép được" : label}
    </Button>
  );
}

export type ShareInfo = {
  path: string; expiresAt: string; count: number; title: string; message: string | null;
  customerName: string | null; customerPhone: string | null; salesName: string; salesPhone: string | null;
};

/** Kết quả sau khi tạo link: link + nút sao chép + mẫu tin nhắn Zalo. */
export function ShareResult({ info }: { info: ShareInfo }) {
  const origin = useOrigin();
  const url = `${origin}${info.path}`;
  const text = shareMessage({
    customerName: info.customerName, title: info.title, url, count: info.count, message: info.message,
    salesName: info.salesName, salesPhone: info.salesPhone, expiresAt: new Date(info.expiresAt),
  });
  const zalo = zaloLink(info.customerPhone);
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
        <p className="text-sm font-semibold text-emerald-800">Link gửi khách ({info.count} phòng)</p>
        <p className="mt-1 break-all font-mono text-sm text-slate-800">{url}</p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <CopyButton text={text} label="Sao chép tin nhắn Zalo" copiedLabel="Đã chép — dán vào Zalo" variant="primary" className="w-full" />
        <CopyButton text={url} label="Sao chép link" className="w-full" />
        {zalo && (
          <a href={zalo} target="_blank" rel="noreferrer" className={buttonClass("secondary", "md", "w-full")}>
            <MessageCircle className="size-4" /> Mở Zalo khách
          </a>
        )}
        <a href={info.path} target="_blank" rel="noreferrer" className={buttonClass("ghost", "md", "w-full")}>
          <ExternalLink className="size-4" /> Xem như khách
        </a>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-slate-500 hover:text-slate-700">Xem mẫu tin nhắn</summary>
        <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-xs text-slate-700 ring-1 ring-slate-200">{text}</pre>
      </details>
    </div>
  );
}

/** Dòng link của bộ sưu tập đã tạo (trang khách): sao chép nhanh. */
export function ShareLinkRow({ path, info }: { path: string; info: Omit<ShareInfo, "path"> }) {
  const origin = useOrigin();
  const url = `${origin}${path}`;
  const text = shareMessage({
    customerName: info.customerName, title: info.title, url, count: info.count, message: info.message,
    salesName: info.salesName, salesPhone: info.salesPhone, expiresAt: new Date(info.expiresAt),
  });
  return (
    <div className="flex flex-wrap gap-2">
      <CopyButton text={text} label="Chép tin Zalo" size="sm" />
      <CopyButton text={url} label="Chép link" size="sm" variant="ghost" />
      <a href={path} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}><ExternalLink className="size-4" /> Mở</a>
    </div>
  );
}
