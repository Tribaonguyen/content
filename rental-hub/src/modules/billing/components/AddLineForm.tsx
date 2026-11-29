"use client";
import { useActionState } from "react";
import { Field, Input, Select } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { addInvoiceLineAction } from "../actions";

/** Thêm phụ thu / giảm trừ vào hóa đơn NHÁP. */
export function AddLineForm({ invoiceId }: { invoiceId: string }) {
  const [state, action] = useActionState(addInvoiceLineAction, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <Field label="Loại khoản" htmlFor="line-kind" error={fieldError(state, "kind")}>
        <Select id="line-kind" name="kind" defaultValue="other">
          <option value="other">Phụ thu (cộng thêm)</option>
          <option value="discount">Giảm trừ (trừ bớt)</option>
        </Select>
      </Field>
      <Field label="Nội dung" htmlFor="line-desc" required error={fieldError(state, "description")}>
        <Input id="line-desc" name="description" placeholder="VD: Phí sửa khóa / Giảm giá tháng đầu" />
      </Field>
      <Field label="Số tiền" htmlFor="line-amount" required error={fieldError(state, "amount")} hint='Luôn nhập số dương, vd "150k"'>
        <Input id="line-amount" name="amount" inputMode="numeric" autoComplete="off" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton variant="secondary" className="w-full" pendingText="Đang thêm...">Thêm vào hóa đơn</SubmitButton>
    </form>
  );
}
