"use client";
import Link from "next/link";
import { useActionState } from "react";
import { AlertTriangle, CheckCircle2, FilePlus2 } from "lucide-react";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage } from "@/components/ui/FormMessage";
import { formatVND } from "@/core/format";
import { generateInvoicesAction } from "../actions";

/** Nút "Lập hóa đơn kỳ này" + báo cáo kết quả (tạo / bỏ qua / thiếu chỉ số). */
export function GenerateInvoicesForm({ buildingId, period, readingsHref, pending }: { buildingId: string; period: string; readingsHref: string; pending: number }) {
  const [state, action] = useActionState(generateInvoicesAction, null);
  const report = state?.ok ? state.data : undefined;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="buildingId" value={buildingId} />
      <input type="hidden" name="period" value={period} />
      <SubmitButton className="w-full" pendingText="Đang lập hóa đơn..." {...(pending === 0 ? { disabled: true } : {})} variant={pending === 0 ? "secondary" : "primary"}>
        <FilePlus2 className="size-4" /> {pending === 0 ? "Đã lập đủ hóa đơn" : `Lập hóa đơn kỳ này (${pending})`}
      </SubmitButton>
      <FormMessage state={state} />
      {report && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <p className="flex items-start gap-2 text-slate-800">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <span>
              Tạo <b>{report.created}</b> hóa đơn nháp{report.created > 0 && <> ({formatVND(report.total)})</>}
              {" · "}bỏ qua <b>{report.skipped}</b> (đã có)
              {" · "}thiếu chỉ số <b className={report.missing.length ? "text-red-600" : undefined}>{report.missing.length}</b>
            </span>
          </p>
          {report.missing.length > 0 && (
            <div className="rounded-md border border-red-200 bg-red-50 p-2 text-red-800">
              <p className="font-medium">Chưa lập được (thiếu chỉ số):</p>
              <ul className="mt-1 list-inside list-disc">
                {report.missing.map((m) => (
                  <li key={m.roomCode}>Phòng {m.roomCode}: {m.services.join(", ")}</li>
                ))}
              </ul>
              <Link href={readingsHref} className="mt-1 inline-block font-medium underline">Ghi chỉ số còn thiếu →</Link>
            </div>
          )}
          {report.warnings.map((w) => (
            <p key={w} className="flex items-start gap-2 text-amber-800">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {w}
            </p>
          ))}
        </div>
      )}
    </form>
  );
}
