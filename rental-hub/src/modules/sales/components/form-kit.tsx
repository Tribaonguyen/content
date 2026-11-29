"use client";
/**
 * Bộ form client của module Sale: gửi qua onSubmit + startTransition để React 19 KHÔNG xóa ô đã nhập khi server báo lỗi.
 */
import { startTransition, useActionState, useEffect, useRef, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import type { ActionResult } from "@/core/action";
import { buttonClass } from "@/components/ui/Button";

export type FormAction<T = undefined> = (prev: ActionResult<T>, fd: FormData) => Promise<ActionResult<T>>;

export function useActionForm<T = undefined>(action: FormAction<T>, opts: { resetOnSuccess?: boolean; onSuccess?: (s: ActionResult<T>) => void } = {}) {
  const [state, dispatch, pending] = useActionState<ActionResult<T>, FormData>(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const fd = new FormData(e.currentTarget, submitter ?? null);
    startTransition(() => dispatch(fd));
  };
  const { resetOnSuccess, onSuccess } = opts;
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  });
  useEffect(() => {
    if (state?.ok) {
      if (resetOnSuccess) formRef.current?.reset();
      onSuccessRef.current?.(state);
    }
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
