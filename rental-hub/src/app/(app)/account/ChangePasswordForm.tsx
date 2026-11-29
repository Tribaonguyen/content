"use client";
import { useActionState } from "react";
import { changeMyPasswordAction } from "./actions";
import { Field, Input } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";

export function ChangePasswordForm({ currentLabel = "Mật khẩu hiện tại", email }: { currentLabel?: string; email?: string }) {
  const [state, action] = useActionState(changeMyPasswordAction, null);
  return (
    <form action={action} className="max-w-md space-y-4">
      {/* Giúp trình quản lý mật khẩu lưu đúng tài khoản */}
      {email && <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />}
      <Field label={currentLabel} htmlFor="current" error={fieldError(state, "current")}>
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </Field>
      <Field label="Mật khẩu mới" htmlFor="next" hint="Tối thiểu 8 ký tự" error={fieldError(state, "next")}>
        <Input id="next" name="next" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
      </Field>
      <Field label="Nhập lại mật khẩu mới" htmlFor="confirm" error={fieldError(state, "confirm")}>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <FormMessage state={state} />
      <SubmitButton className="w-full sm:w-auto">Lưu mật khẩu mới</SubmitButton>
    </form>
  );
}
