"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/Button";

/** Sao chép tin nhắn nhắc phí (gửi Zalo) vào clipboard; có xem trước nội dung. */
export function CopyReminderButton({ text, block }: { text: string; block?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function copy() {
    setFailed(false);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Trình duyệt cũ / không phải HTTPS: dùng textarea tạm
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (!ok) { setFailed(true); return; }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className="space-y-2">
      <Button type="button" variant="secondary" onClick={copy} className={block ? "w-full" : undefined}>
        {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
        {copied ? "Đã sao chép — dán vào Zalo" : "Sao chép tin nhắn nhắc phí"}
      </Button>
      {failed && <p className="text-xs text-red-600">Không sao chép được tự động — hãy chọn và sao chép nội dung bên dưới.</p>}
      <details className="text-sm" open={failed}>
        <summary className="cursor-pointer text-slate-500 hover:text-slate-700">Xem nội dung tin nhắn</summary>
        <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-xs text-slate-700 ring-1 ring-slate-200">{text}</pre>
      </details>
    </div>
  );
}
