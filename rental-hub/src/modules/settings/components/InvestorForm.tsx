"use client";
import { useActionState, useState } from "react";
import type { ActionResult } from "@/core/action";
import { Field, FormGrid, Input, Textarea } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";

type Values = { code: string; name: string; phone: string | null; email: string | null; note: string | null };

/** Form thêm/sửa chủ đầu tư (ô nhập có kiểm soát để không mất dữ liệu khi báo lỗi). */
export function InvestorForm({
  action, initial, submitLabel = "Lưu",
}: {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  initial?: Values;
  submitLabel?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const [v, setV] = useState({
    code: initial?.code ?? "",
    name: initial?.name ?? "",
    phone: initial?.phone ?? "",
    email: initial?.email ?? "",
    note: initial?.note ?? "",
  });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setV((old) => ({ ...old, [k]: e.target.value }));

  return (
    <form action={formAction} className="space-y-4">
      <FormGrid>
        <Field label="Mã CĐT" htmlFor="code" required error={fieldError(state, "code")} hint="Viết hoa, không dấu, duy nhất — vd AP, BM, HT-01.">
          <Input
            id="code"
            name="code"
            value={v.code}
            onChange={(e) => setV((old) => ({ ...old, code: e.target.value.toUpperCase() }))}
            required
            maxLength={20}
            autoCapitalize="characters"
            className="font-mono uppercase"
          />
        </Field>
        <Field label="Tên chủ đầu tư" htmlFor="name" required error={fieldError(state, "name")}>
          <Input id="name" name="name" value={v.name} onChange={set("name")} required maxLength={150} placeholder="CĐT An Phát" />
        </Field>
        <Field label="Số điện thoại" htmlFor="phone" error={fieldError(state, "phone")}>
          <Input id="phone" name="phone" type="tel" inputMode="tel" value={v.phone} onChange={set("phone")} />
        </Field>
        <Field label="Email" htmlFor="email" error={fieldError(state, "email")}>
          <Input id="email" name="email" type="email" value={v.email} onChange={set("email")} />
        </Field>
        <Field label="Ghi chú" htmlFor="note" error={fieldError(state, "note")} className="sm:col-span-2">
          <Textarea id="note" name="note" value={v.note} onChange={set("note")} maxLength={1000} rows={3} />
        </Field>
      </FormGrid>
      <FormMessage state={state} />
      <SubmitButton>{submitLabel}</SubmitButton>
    </form>
  );
}

const confirmClick = (msg: string) => (e: React.MouseEvent<HTMLButtonElement>) => {
  if (!window.confirm(msg)) e.preventDefault();
};

/** Lưu trữ / khôi phục CĐT. Lưu trữ chỉ khi không còn tòa đang hoạt động (service kiểm tra lại). */
export function InvestorArchiveForm({
  archived, activeBuildingCount, archiveAction, restoreAction,
}: {
  archived: boolean;
  activeBuildingCount: number;
  archiveAction: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  restoreAction: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
}) {
  const [archiveState, doArchive] = useActionState(archiveAction, null);
  const [restoreState, doRestore] = useActionState(restoreAction, null);

  if (archived) {
    return (
      <form action={doRestore} className="space-y-3">
        <p className="text-sm text-slate-600">CĐT đang ở trạng thái lưu trữ: không hiện trong danh sách chọn phạm vi.</p>
        <FormMessage state={restoreState} />
        <SubmitButton variant="secondary" pendingText="Đang khôi phục...">Khôi phục CĐT</SubmitButton>
      </form>
    );
  }
  return (
    <form action={doArchive} className="space-y-3">
      {activeBuildingCount > 0 ? (
        <p className="text-sm text-slate-600">
          Còn <b>{activeBuildingCount}</b> tòa đang hoạt động. Chỉ lưu trữ được CĐT khi không còn tòa nào đang hoạt động.
        </p>
      ) : (
        <p className="text-sm text-slate-600">Lưu trữ để ẩn CĐT khỏi danh sách. Dữ liệu cũ vẫn được giữ nguyên.</p>
      )}
      <FormMessage state={archiveState} />
      <SubmitButton
        variant="danger"
        pendingText="Đang lưu trữ..."
        disabled={activeBuildingCount > 0}
        onClick={confirmClick("Lưu trữ chủ đầu tư này?")}
      >
        Lưu trữ CĐT
      </SubmitButton>
    </form>
  );
}
