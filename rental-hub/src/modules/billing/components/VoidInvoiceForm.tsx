"use client";
import { useActionState } from "react";
import { Field, Textarea } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { voidInvoiceAction } from "../actions";

/** Hủy hóa đơn: nháp → hủy ngay; đã phát hành → bắt buộc lý do (chỉ khi chưa có phiếu thu). */
export function VoidInvoiceForm({ invoiceId, code, draft }: { invoiceId: string; code: string; draft: boolean }) {
  const [state, action] = useActionState(voidInvoiceAction, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        const msg = draft ? `Hủy hóa đơn nháp ${code}?` : `Hủy hóa đơn ${code}? Hóa đơn đã hủy không khôi phục được — cần lập lại.`;
        if (!window.confirm(msg)) e.preventDefault();
      }}
      className="space-y-3"
    >
      <input type="hidden" name="invoiceId" value={invoiceId} />
      {!draft && (
        <Field label="Lý do hủy" htmlFor="void-reason" required error={fieldError(state, "reason")}>
          <Textarea id="void-reason" name="reason" rows={2} required minLength={3} placeholder="VD: Ghi sai chỉ số điện, lập lại" />
        </Field>
      )}
      <FormMessage state={state} />
      <SubmitButton variant="danger" className="w-full" pendingText="Đang hủy...">{draft ? "Hủy hóa đơn nháp" : "Hủy hóa đơn"}</SubmitButton>
    </form>
  );
}
