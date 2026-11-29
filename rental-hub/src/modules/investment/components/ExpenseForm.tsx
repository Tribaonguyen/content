"use client";
/** Ghi khoản chi thực tế (giải ngân) theo hạng mục. Không xóa — sai thì ghi khoản điều chỉnh số âm kèm lý do. */
import { useActionState, useState } from "react";
import { formatVND, parseMoney, todayISO } from "@/core/format";
import type { ActionResult } from "@/core/action";
import { Field, Input, Select } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { EXPENSE_CATEGORIES } from "../model";
import { addExpenseAction } from "../actions";

type State = { result: ActionResult; values: Record<string, string>; version: number };

export function ExpenseForm({ projectId }: { projectId: string }) {
  const [amount, setAmount] = useState("");
  // React 19 tự reset form sau action → giữ lại giá trị khi lỗi (key={version} + defaultValue)
  const [s, action] = useActionState<State, FormData>(async (prev, fd) => {
    const result = await addExpenseAction(prev.result, fd);
    const values: Record<string, string> = {};
    if (!result?.ok) fd.forEach((v, k) => { if (typeof v === "string") values[k] = v; });
    setAmount(result?.ok ? "" : values.amount ?? "");
    return { result, values, version: prev.version + 1 };
  }, { result: null, values: {}, version: 0 });
  const state = s.result;
  const v = s.values;
  const t = amount.trim();
  const neg = t.startsWith("-") || t.startsWith("−");
  const parsed = t ? parseMoney(neg ? t.slice(1) : t) : null;
  const hint = !t ? "vd: 12tr5 · số âm = điều chỉnh giảm" : parsed === null ? "Chưa đọc được số tiền" : `= ${neg ? "−" : ""}${formatVND(parsed)}`;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="projectId" value={projectId} />
      <div key={s.version} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Field label="Hạng mục" htmlFor="category" error={fieldError(state, "category")} className="lg:col-span-2">
          <Select id="category" name="category" defaultValue={v.category ?? "renovation"}>
            {Object.entries(EXPENSE_CATEGORIES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </Select>
        </Field>
        <Field label="Nội dung chi" htmlFor="description" required error={fieldError(state, "description")} className="lg:col-span-2">
          <Input id="description" name="description" required maxLength={300} defaultValue={v.description} placeholder="vd: Tạm ứng nhà thầu sơn đợt 1" />
        </Field>
        <Field label="Số tiền" htmlFor="amount" required error={fieldError(state, "amount")} hint={hint}>
          <Input id="amount" name="amount" required value={amount} onChange={(e) => setAmount(e.target.value)} className="tabular-nums" autoComplete="off" placeholder="vd: 12tr5" />
        </Field>
        <Field label="Ngày chi" htmlFor="spentAt" required error={fieldError(state, "spentAt")}>
          <Input id="spentAt" name="spentAt" type="date" required defaultValue={v.spentAt ?? todayISO()} max={todayISO()} />
        </Field>
        <Field label="Nhà cung cấp" htmlFor="vendor" className="lg:col-span-2">
          <Input id="vendor" name="vendor" maxLength={200} defaultValue={v.vendor} />
        </Field>
        <Field label="Ghi chú / lý do điều chỉnh" htmlFor="note" error={fieldError(state, "note")} className="lg:col-span-3">
          <Input id="note" name="note" maxLength={1000} defaultValue={v.note} />
        </Field>
        <div className="flex items-end lg:col-span-1">
          <SubmitButton className="w-full" pendingText="Đang ghi...">Ghi khoản chi</SubmitButton>
        </div>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
