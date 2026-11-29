"use client";
import { useState } from "react";
import { Check, Copy, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/Button";

/** Hiện mật khẩu vừa sinh đúng 1 lần (không lưu ở đâu khác) + nút sao chép. */
export function OneTimePassword({ password, email }: { password: string; email?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
        <KeyRound className="size-4" /> Mật khẩu đăng nhập{email ? ` của ${email}` : ""}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="select-all rounded-md border border-amber-200 bg-white px-3 py-2 font-mono text-lg tracking-wider text-slate-900">
          {password}
        </code>
        <Button type="button" variant="secondary" size="sm" onClick={copy}>
          {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
          {copied ? "Đã chép" : "Sao chép"}
        </Button>
      </div>
      <p className="text-xs text-amber-800">
        Mật khẩu chỉ hiển thị <b>một lần</b> — hệ thống không lưu bản gốc. Gửi riêng cho nhân viên (Zalo/SMS cá nhân),
        không gửi vào nhóm chung.
      </p>
    </div>
  );
}
