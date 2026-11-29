"use client";
import { useActionState, useState } from "react";
import { CheckCircle2, Loader2, Play, RotateCcw, Upload } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { formatVND } from "@/core/format";
import type { LogStatus } from "@/db/schema/logbook";
import { addLogPhotosAction, reopenLogEntryAction, resolveLogEntryAction, startLogEntryAction } from "../actions";
import { PhotoPicker, usePhotoAction } from "./PhotoPicker";

function StartForm({ id }: { id: string }) {
  const [state, action] = useActionState(startLogEntryAction.bind(null, id), null);
  return (
    <form action={action} className="space-y-2">
      <SubmitButton variant="secondary" size="lg" className="w-full" pendingText="Đang cập nhật...">
        <Play className="size-5" aria-hidden /> Bắt đầu xử lý
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

function ResolveForm({ id, cost, onCancel }: { id: string; cost: number | null; onCancel: () => void }) {
  const { state, pending, onSubmit, picker } = usePhotoAction(resolveLogEntryAction.bind(null, id));
  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4" noValidate>
      <h3 className="flex items-center gap-2 font-semibold text-emerald-900">
        <CheckCircle2 className="size-5" aria-hidden /> Hoàn tất xử lý
      </h3>
      <Field label="Kết quả xử lý" htmlFor="resolutionNote" required error={fieldError(state, "resolutionNote")}>
        <Textarea
          id="resolutionNote"
          name="resolutionNote"
          rows={3}
          maxLength={5000}
          placeholder="Đã làm gì, thay vật tư gì, tình trạng sau sửa..."
          className="bg-white text-base sm:text-sm"
          autoFocus
        />
      </Field>
      <Field label="Tổng chi phí" htmlFor="resolve-cost" hint="Gõ nhanh: 350k, 1tr2 · để trống = giữ nguyên" error={fieldError(state, "cost")}>
        <Input id="resolve-cost" name="cost" defaultValue={cost ? formatVND(cost, false) : ""} placeholder="0" autoComplete="off" className="h-11 bg-white" />
      </Field>
      <PhotoPicker picker={picker} label="Ảnh sau xử lý" />
      <FormMessage state={state} />
      <div className="flex gap-2">
        <Button type="button" variant="secondary" size="lg" onClick={onCancel} disabled={pending}>Hủy</Button>
        <button type="submit" disabled={pending || picker.busy} className={buttonClass("success", "lg", "flex-1")}>
          {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <CheckCircle2 className="size-5" aria-hidden />}
          {pending ? "Đang lưu..." : "Xác nhận hoàn tất"}
        </button>
      </div>
    </form>
  );
}

function ReopenForm({ id }: { id: string }) {
  const [state, action] = useActionState(reopenLogEntryAction.bind(null, id), null);
  const [show, setShow] = useState(false);
  if (!show) {
    return (
      <Button type="button" variant="secondary" size="lg" className="w-full" onClick={() => setShow(true)}>
        <RotateCcw className="size-5" aria-hidden /> Mở lại
      </Button>
    );
  }
  return (
    <form action={action} className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
      <Field label="Lý do mở lại" htmlFor="reason" hint="VD: khách báo sự cố tái diễn" error={fieldError(state, "reason")}>
        <Input id="reason" name="reason" maxLength={1000} autoComplete="off" className="h-11 bg-white" autoFocus />
      </Field>
      <FormMessage state={state} />
      <div className="flex gap-2">
        <Button type="button" variant="secondary" size="lg" onClick={() => setShow(false)}>Hủy</Button>
        <SubmitButton variant="primary" size="lg" className="flex-1" pendingText="Đang mở lại...">
          <RotateCcw className="size-5" aria-hidden /> Xác nhận mở lại
        </SubmitButton>
      </div>
    </form>
  );
}

/** Nút quy trình xử lý: Bắt đầu xử lý → Hoàn tất → (Mở lại). */
export function WorkflowPanel({ id, status, cost }: { id: string; status: LogStatus; cost: number | null }) {
  const [resolving, setResolving] = useState(false);
  if (status === "resolved") return <ReopenForm id={id} />;
  if (resolving) return <ResolveForm id={id} cost={cost} onCancel={() => setResolving(false)} />;
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {status === "open" && <StartForm id={id} />}
      <Button type="button" variant="success" size="lg" className={status === "open" ? "w-full" : "w-full sm:col-span-2"} onClick={() => setResolving(true)}>
        <CheckCircle2 className="size-5" aria-hidden /> Hoàn tất
      </Button>
    </div>
  );
}

/** Form thêm ảnh vào nhật ký đã có. */
export function AddPhotosForm({ id }: { id: string }) {
  const { state, pending, onSubmit, picker } = usePhotoAction(addLogPhotosAction.bind(null, id));
  const count = picker.photos.length;
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <PhotoPicker picker={picker} label="Thêm ảnh" />
      {count > 0 && (
        <button type="submit" disabled={pending || picker.busy} className={buttonClass("primary", "lg", "w-full")}>
          {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Upload className="size-5" aria-hidden />}
          {pending ? "Đang tải ảnh lên..." : `Tải lên ${count} ảnh`}
        </button>
      )}
      <FormMessage state={state} />
    </form>
  );
}
