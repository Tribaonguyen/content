"use client";
import { useActionState } from "react";
import { changeMyPasswordAction } from "./actions";
import { Field, Input } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";

export function ChangePasswordForm() {
  const [state, action] = useActionState(changeMyPasswordAction, null);
  return (
    <form action={action} className="max-w-md space-y-4">
      <Field label="Mật khẩu hiện tại" htmlFor="current" error={fieldError(state, "current")}>
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </Field>
      <Field label="Mật khẩu mới" htmlFor="next" hint="Tối thiểu 8 ký tự" error={fieldError(state, "next")}>
        <Input id="next" name="next" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <Field label="Nhập lại mật khẩu mới" htmlFor="confirm" error={fieldError(state, "confirm")}>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <FormMessage state={state} />
      <SubmitButton>Đổi mật khẩu</SubmitButton>
    </form>
  );
}
