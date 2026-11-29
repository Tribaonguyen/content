"use client";
/** Hành động trên trang dự án: đổi trạng thái, nhân bản, in hồ sơ. */
import { useActionState } from "react";
import { Copy, Printer } from "lucide-react";
import { INVESTMENT_STATUS } from "@/core/labels";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage } from "@/components/ui/FormMessage";
import { changeStatusAction, duplicateProjectAction } from "../actions";

export function StatusForm({ id, status }: { id: string; status: string }) {
  const [state, action] = useActionState(changeStatusAction, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <div className="flex items-center gap-2">
        <Select name="status" defaultValue={status} aria-label="Trạng thái dự án" className="h-8 w-auto py-0 text-sm" key={status}>
          {Object.entries(INVESTMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
        <SubmitButton variant="secondary" size="sm" pendingText="Đang đổi...">Đổi trạng thái</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function DuplicateButton({ id }: { id: string }) {
  const [state, action] = useActionState(duplicateProjectAction, null);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton variant="secondary" size="sm" pendingText="Đang nhân bản..." title="Tạo bản sao để làm phương án khác">
        <Copy className="size-4" /> Nhân bản
      </SubmitButton>
      {state && !state.ok && <p className="mt-1 text-xs text-red-600">{state.error}</p>}
    </form>
  );
}

export function PrintButton({ label = "In / lưu PDF" }: { label?: string }) {
  return (
    <Button type="button" onClick={() => window.print()}>
      <Printer className="size-4" /> {label}
    </Button>
  );
}
