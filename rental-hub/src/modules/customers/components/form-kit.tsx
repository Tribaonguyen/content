"use client";
/**
 * Bộ form dùng chung của module.
 * Gửi form qua onSubmit + startTransition (thay vì <form action>) để React 19 KHÔNG tự xóa các ô đã nhập
 * khi server trả lỗi validate — form dài (hồ sơ khách, hợp đồng) không phải nhập lại.
 */
import { startTransition, useActionState, useEffect, useRef, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import type { ActionResult } from "@/core/action";
import { buttonClass } from "@/components/ui/Button";

export type FormAction = (prev: ActionResult, fd: FormData) => Promise<ActionResult>;

export function useActionForm(action: FormAction, opts: { resetOnSuccess?: boolean } = {}) {
  const [state, dispatch, pending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const fd = new FormData(e.currentTarget, submitter ?? null);
    startTransition(() => dispatch(fd));
  };
  const { resetOnSuccess } = opts;
  useEffect(() => {
    if (resetOnSuccess && state?.ok) formRef.current?.reset();
  }, [state, resetOnSuccess]);
  return { state, pending, onSubmit, formRef };
}

export function PendingButton({
  pending, children, pendingText = "Đang lưu...", variant = "primary", size = "md", className, disabled, ...props
}: ComponentProps<"button"> & {
  pending: boolean;
  pendingText?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "success";
  size?: "sm" | "md" | "lg";
  children: ReactNode;
}) {
  return (
    <button type="submit" disabled={pending || disabled} className={buttonClass(variant, size, className)} {...props}>
      {pending && <Loader2 className="size-4 animate-spin" />}
      {pending ? pendingText : children}
    </button>
  );
}
