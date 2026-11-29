"use client";
import { useActionState } from "react";
import type { ActionResult } from "@/core/action";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage } from "@/components/ui/FormMessage";
import { cn } from "@/components/ui/cn";

/** Nút gọi Server Action kèm trường ẩn + hộp xác nhận + thông báo kết quả. */
export function ActionButton({
  action, fields, children, pendingText = "Đang xử lý...", confirmText, variant = "primary", size = "md", className, block, disabled,
}: {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  fields: Record<string, string>;
  children: React.ReactNode;
  pendingText?: string;
  confirmText?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "success";
  size?: "sm" | "md" | "lg";
  className?: string;
  block?: boolean;
  disabled?: boolean;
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
      <SubmitButton variant={variant} size={size} pendingText={pendingText} {...(disabled ? { disabled: true } : {})} className={cn(block && "w-full")}>{children}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
