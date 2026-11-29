"use client";
/**
 * Form "Đặt lịch xem" trên trang công khai /s/[token] — khách không cần đăng nhập.
 */
import { useMemo, useState } from "react";
import { CalendarCheck, CheckCircle2 } from "lucide-react";
import { Field, Input, Textarea } from "@/components/ui/Form";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { Button } from "@/components/ui/Button";
import { publicBookingAction } from "../public-actions";
import { toLocalDateTimeInput } from "../logic";
import { PendingButton, useActionForm } from "./form-kit";

export function PublicBookingForm({ token, itemRef, disabled }: { token: string; itemRef: string; disabled?: boolean }) {
  const [defaultAt, setDefaultAt] = useState<string | null>(null); // null = form đang đóng
  const action = useMemo(() => publicBookingAction.bind(null, token), [token]);
  const { state, pending, onSubmit } = useActionForm(action);
  const openForm = () => {
    const tomorrow = toLocalDateTimeInput(new Date(Date.now() + 24 * 3_600_000)).slice(0, 10);
    setDefaultAt(`${tomorrow}T18:00`); // mặc định 18:00 ngày mai (giờ VN)
  };

  if (state?.ok) {
    return (
      <div className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0" /> <span>{state.message}</span>
      </div>
    );
  }
  if (defaultAt === null) {
    return (
      <Button type="button" size="lg" className="w-full" disabled={disabled} onClick={openForm}>
        <CalendarCheck className="size-5" /> {disabled ? "Phòng vừa có người đặt" : "Đặt lịch xem"}
      </Button>
    );
  }
  const id = (s: string) => `${itemRef}-${s}`;
  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
      <input type="hidden" name="ref" value={itemRef} />
      {/* Ô bẫy bot: người thật không thấy */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <Field label="Họ tên" htmlFor={id("name")} required error={fieldError(state, "fullName")}>
        <Input id={id("name")} name="fullName" autoComplete="name" required placeholder="Nguyễn Văn A" />
      </Field>
      <Field label="Số điện thoại" htmlFor={id("phone")} required error={fieldError(state, "phone")}>
        <Input id={id("phone")} name="phone" type="tel" inputMode="tel" autoComplete="tel" required placeholder="0901 234 567" />
      </Field>
      <Field label="Thời gian muốn xem" htmlFor={id("at")} required error={fieldError(state, "preferredAt")}>
        <Input id={id("at")} name="preferredAt" type="datetime-local" defaultValue={defaultAt} required />
      </Field>
      <Field label="Lời nhắn" htmlFor={id("note")}>
        <Textarea id={id("note")} name="note" rows={2} maxLength={300} placeholder="Mình đi 2 người, có 1 xe máy..." />
      </Field>
      <FormMessage state={state} />
      <PendingButton pending={pending} size="lg" className="w-full" pendingText="Đang gửi..."><CalendarCheck className="size-5" /> Gửi yêu cầu xem phòng</PendingButton>
      <p className="text-center text-xs text-slate-500">Thông tin chỉ dùng để nhân viên tư vấn liên hệ xác nhận lịch.</p>
    </form>
  );
}
