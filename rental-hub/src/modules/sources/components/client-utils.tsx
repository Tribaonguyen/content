"use client";
/**
 * Tiện ích form phía client của module:
 *  - useSubmitAction: gọi Server Action qua onSubmit (KHÔNG để React tự reset form khi lỗi → không mất dữ liệu đã dán/nhập).
 *  - PendingButton: nút submit có trạng thái đang xử lý (dùng với useSubmitAction).
 *  - ActionButton: nút gọi action kèm trường ẩn + hộp xác nhận.
 *  - AutoSubmitSelect: ô chọn tự gửi form GET chứa nó.
 */
import { useActionState, useTransition, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import type { ActionResult } from "@/core/action";
import { buttonClass } from "@/components/ui/Button";
import { Select } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage } from "@/components/ui/FormMessage";
import { cn } from "@/components/ui/cn";

type Action = (prev: ActionResult, fd: FormData) => Promise<ActionResult>;

export function useSubmitAction(action: Action, transform?: (fd: FormData) => void) {
  const [state, dispatch, actionPending] = useActionState(action, null);
  const [transitionPending, startTransition] = useTransition();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const confirmText = submitter?.dataset.confirm;
    if (confirmText && !window.confirm(confirmText)) return;
    const fd = new FormData(e.currentTarget, submitter);
    transform?.(fd);
    startTransition(() => dispatch(fd));
  };
  return { state, onSubmit, pending: actionPending || transitionPending };
}

export function PendingButton({
  pending, children, pendingText = "Đang xử lý...", variant = "primary", size = "md", className, ...props
}: ComponentProps<"button"> & { pending: boolean; pendingText?: string; variant?: "primary" | "secondary" | "ghost" | "danger" | "success"; size?: "sm" | "md" | "lg" }) {
  return (
    <button type="submit" {...props} disabled={pending || props.disabled} className={buttonClass(variant, size, className)}>
      {pending && <Loader2 className="size-4 animate-spin" />}
      {pending ? pendingText : children}
    </button>
  );
}

/** Nút gọi Server Action kèm trường ẩn + hộp xác nhận + thông báo kết quả. */
export function ActionButton({
  action, fields, children, pendingText = "Đang xử lý...", confirmText, variant = "primary", size = "md", className, block,
}: {
  action: Action;
  fields: Record<string, string>;
  children: ReactNode;
  pendingText?: string;
  confirmText?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "success";
  size?: "sm" | "md" | "lg";
  className?: string;
  block?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
      className={cn("space-y-2", className)}
    >
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <SubmitButton variant={variant} size={size} pendingText={pendingText} className={cn(block && "w-full")}>{children}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function AutoSubmitSelect(props: ComponentProps<typeof Select>) {
  return (
    <Select
      {...props}
      onChange={(e) => {
        props.onChange?.(e);
        e.currentTarget.form?.requestSubmit();
      }}
    />
  );
}
