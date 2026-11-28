"use client";
import { CheckCircle2, AlertCircle } from "lucide-react";
import type { ActionResult } from "@/core/action";

/** Hiển thị kết quả Server Action (lỗi/thành công). */
export function FormMessage({ state }: { state: ActionResult<unknown> }) {
  if (!state) return null;
  if (state.ok) {
    if (!state.message) return null;
    return (
      <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> {state.message}
      </div>
    );
  }
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      <AlertCircle className="mt-0.5 size-4 shrink-0" /> {state.error}
    </div>
  );
}

/** Lấy lỗi theo field từ ActionResult. */
export function fieldError(state: ActionResult<unknown>, name: string): string | undefined {
  return state && !state.ok ? state.fieldErrors?.[name] : undefined;
}
