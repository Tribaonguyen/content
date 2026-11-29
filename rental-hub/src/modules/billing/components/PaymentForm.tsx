"use client";
import { useActionState } from "react";
import { Field, FormGrid, Input, Select } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { PAYMENT_METHODS } from "@/core/labels";
import { formatVND } from "@/core/format";
import { recordPaymentAction } from "../actions";

/** Ghi nhận thu tiền: số tiền mặc định = còn nợ. */
export function PaymentForm({ invoiceId, remaining, today }: { invoiceId: string; remaining: number; today: string }) {
  const [state, action] = useActionState(recordPaymentAction, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <Field label="Số tiền thu" htmlFor="pay-amount" required error={fieldError(state, "amount")} hint={`Còn nợ ${formatVND(remaining)} · gõ được "500k", "4tr1"`}>
        <Input id="pay-amount" name="amount" inputMode="numeric" defaultValue={remaining.toLocaleString("vi-VN")} autoComplete="off" className="text-base font-semibold tabular-nums" />
      </Field>
      <FormGrid>
        <Field label="Phương thức" htmlFor="pay-method" required error={fieldError(state, "method")}>
          <Select id="pay-method" name="method" defaultValue="bank">
            {Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Ngày thu" htmlFor="pay-date" required error={fieldError(state, "paidAt")}>
          <Input id="pay-date" name="paidAt" type="date" defaultValue={today} max={today} />
        </Field>
      </FormGrid>
      <Field label="Mã giao dịch" htmlFor="pay-ref" error={fieldError(state, "reference")} hint="Mã tham chiếu ngân hàng (nếu chuyển khoản)">
        <Input id="pay-ref" name="reference" placeholder="FT26332..." autoComplete="off" />
      </Field>
      <Field label="Ghi chú" htmlFor="pay-note" error={fieldError(state, "note")}>
        <Input id="pay-note" name="note" placeholder="VD: khách chuyển 2 lần" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton variant="success" className="w-full" pendingText="Đang ghi nhận...">Ghi nhận thu tiền</SubmitButton>
    </form>
  );
}
